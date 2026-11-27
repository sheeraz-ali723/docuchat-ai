import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.dependencies import CurrentUser, DatabaseSession
from app.models import ChatMessage, ChatSource, Document, DocumentChunk
from app.rag import (
    GeminiNotConfiguredError,
    GeminiServiceError,
    embed_question,
    generate_answer,
)
from app.schemas import ChatMessageResponse, ChatRequest, ChatResponse, SourceChunkResponse

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("", response_model=ChatResponse)
def chat_with_document(
    payload: ChatRequest,
    current_user: CurrentUser,
    db: DatabaseSession,
) -> ChatResponse:
    document = db.get(Document, payload.document_id)
    if document is None or document.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Question cannot be blank")

    try:
        question_embedding = embed_question(question)
    except GeminiNotConfiguredError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GeminiServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    distance = DocumentChunk.embedding.cosine_distance(question_embedding)
    matches = (
        db.execute(
            select(DocumentChunk, (1 - distance).label("similarity_score"))
            .join(Document, Document.id == DocumentChunk.document_id)
            .where(
                DocumentChunk.document_id == document.id,
                Document.user_id == current_user.id,
            )
            .order_by(distance)
            .limit(4)
        )
        .all()
    )
    if not matches:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This document has no indexed text to search.",
        )

    try:
        answer = generate_answer(question, [chunk.content for chunk, _ in matches])
    except GeminiNotConfiguredError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GeminiServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    user_message = ChatMessage(
        user_id=current_user.id,
        document_id=document.id,
        role="user",
        content=question,
    )
    assistant_message = ChatMessage(
        user_id=current_user.id,
        document_id=document.id,
        role="assistant",
        content=answer,
    )
    db.add_all([user_message, assistant_message])
    db.flush()
    db.add_all(
        ChatSource(
            message_id=assistant_message.id,
            chunk_id=chunk.id,
            chunk_index=chunk.chunk_index,
            source_number=index + 1,
            content=chunk.content,
            similarity_score=float(score),
        )
        for index, (chunk, score) in enumerate(matches)
    )
    db.commit()

    source_chunks = [
        SourceChunkResponse(
            chunk_id=chunk.id,
            chunk_index=chunk.chunk_index,
            source_number=index + 1,
            content=chunk.content,
            similarity_score=float(score),
        )
        for index, (chunk, score) in enumerate(matches)
    ]
    return ChatResponse(answer=answer, source_chunks=source_chunks)


@router.get("/{document_id}", response_model=list[ChatMessageResponse])
def get_chat_history(
    document_id: uuid.UUID,
    current_user: CurrentUser,
    db: DatabaseSession,
) -> list[ChatMessageResponse]:
    document = db.get(Document, document_id)
    if document is None or document.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    messages = db.scalars(
        select(ChatMessage)
        .where(
            ChatMessage.user_id == current_user.id,
            ChatMessage.document_id == document.id,
        )
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
    ).all()
    return [ChatMessageResponse.model_validate(message) for message in messages]
