import uuid
from pathlib import Path
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.config import settings


class StorageService:
    """Persist uploaded documents either in S3 or in the local Docker volume fallback."""

    def __init__(self) -> None:
        self.s3_client = None
        if settings.aws_access_key_id and settings.aws_secret_access_key and settings.aws_s3_bucket:
            self.s3_client = boto3.client(
                "s3",
                region_name=settings.aws_region,
                aws_access_key_id=settings.aws_access_key_id,
                aws_secret_access_key=settings.aws_secret_access_key,
            )

    def save_document(self, file_name: str, content_type: str | None, file_bytes: bytes) -> dict[str, Any]:
        if self.s3_client is not None:
            object_key = self._new_object_key(file_name)
            try:
                self.s3_client.put_object(
                    Bucket=settings.aws_s3_bucket,
                    Key=object_key,
                    Body=file_bytes,
                    ContentType=content_type or "application/pdf",
                )
            except (BotoCoreError, ClientError) as exc:
                raise RuntimeError("Failed to upload file to S3") from exc
            return {
                "provider": "s3",
                "storage_key": object_key,
                "local_path": None,
                "url": f"s3://{settings.aws_s3_bucket}/{object_key}",
            }

        upload_dir = Path(settings.local_upload_dir)
        upload_dir.mkdir(parents=True, exist_ok=True)
        safe_name = self._safe_filename(file_name)
        stored_path = upload_dir / f"{uuid.uuid4()}_{safe_name}"
        stored_path.write_bytes(file_bytes)
        return {
            "provider": "local",
            "storage_key": stored_path.name,
            "local_path": str(stored_path),
            "url": str(stored_path),
        }

    def delete_document(self, document: Any) -> None:
        if document.storage_provider == "s3" and document.storage_key:
            if self.s3_client is None:
                return
            self.s3_client.delete_object(Bucket=settings.aws_s3_bucket, Key=document.storage_key)
            return

        if document.local_path:
            path = Path(document.local_path)
            if path.exists():
                path.unlink()

    @staticmethod
    def _safe_filename(file_name: str) -> str:
        return file_name.replace("/", "_").replace("\\", "_")

    @staticmethod
    def _new_object_key(file_name: str) -> str:
        safe_name = StorageService._safe_filename(file_name)
        return f"documents/{uuid.uuid4()}_{safe_name}"


storage_service = StorageService()
