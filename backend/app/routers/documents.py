import logging
import uuid

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.dependencies import CurrentUser, DatabaseSession
from app.models import Document, DocumentChunk
from app.rag import (
    GeminiNotConfiguredError,
    GeminiServiceError,
    PDFExtractionError,
    embed_documents,
    extract_pdf_text,
    split_text_into_chunks,
)
from app.schemas import DocumentResponse
from app.storage import storage_service

router = APIRouter(prefix="/documents", tags=["documents"])
logger = logging.getLogger(__name__)

MAX_UPLOAD_SIZE_BYTES = settings.max_upload_size_mb * 1024 * 1024


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
def upload_document(
    current_user: CurrentUser,
    db: DatabaseSession,
    file: UploadFile = File(...),
) -> DocumentResponse:
    if file.filename is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A PDF file is required")

    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PDF files are supported")

    content = file.file.read(MAX_UPLOAD_SIZE_BYTES + 1)
    if len(content) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File must be {settings.max_upload_size_mb}MB or smaller",
        )
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The uploaded file is not a valid PDF")

    try:
        extracted_text = extract_pdf_text(content)
    except PDFExtractionError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    chunks = split_text_into_chunks(extracted_text)
    try:
        embeddings = embed_documents(chunks)
    except GeminiNotConfiguredError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GeminiServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    if len(chunks) != len(embeddings):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gemini returned an incomplete embedding response.",
        )

    try:
        stored = storage_service.save_document(file.filename, file.content_type, content)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    document = Document(
        user_id=current_user.id,
        filename=file.filename,
        content_type=file.content_type,
        extracted_text=extracted_text,
        storage_provider=stored["provider"],
        storage_key=stored["storage_key"],
        local_path=stored["local_path"],
        size_bytes=len(content),
    )
    try:
        db.add(document)
        db.flush()
        db.add_all(
            DocumentChunk(
                document_id=document.id,
                chunk_index=index,
                content=chunk,
                embedding=embedding,
            )
            for index, (chunk, embedding) in enumerate(zip(chunks, embeddings, strict=True))
        )
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        try:
            storage_service.delete_document(document)
        except (BotoCoreError, ClientError, OSError, RuntimeError) as cleanup_error:
            logger.error("Could not remove uploaded file after database failure: %s", cleanup_error)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Document metadata could not be saved.",
        ) from exc

    db.refresh(document)
    return DocumentResponse.model_validate(document)


@router.get("", response_model=list[DocumentResponse])
def list_my_documents(current_user: CurrentUser, db: DatabaseSession) -> list[DocumentResponse]:
    documents = (
        db.execute(select(Document).where(Document.user_id == current_user.id).order_by(Document.created_at.desc()))
        .scalars()
        .all()
    )
    return [DocumentResponse.model_validate(document) for document in documents]


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: uuid.UUID, current_user: CurrentUser, db: DatabaseSession) -> None:
    document = db.get(Document, document_id)
    if document is None or document.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    storage_service.delete_document(document)
    db.delete(document)
    db.commit()
