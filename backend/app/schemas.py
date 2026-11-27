import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=160)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: uuid.UUID
    email: EmailStr
    full_name: str | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class DocumentResponse(BaseModel):
    id: uuid.UUID
    filename: str
    content_type: str | None
    storage_provider: str
    storage_key: str | None
    local_path: str | None
    size_bytes: int | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ChatRequest(BaseModel):
    document_id: uuid.UUID
    question: str = Field(min_length=1, max_length=4000)

    @field_validator("question")
    @classmethod
    def trim_question(cls, value: str) -> str:
        question = value.strip()
        if not question:
            raise ValueError("Question cannot be blank")
        return question


class SourceChunkResponse(BaseModel):
    chunk_id: uuid.UUID | None
    chunk_index: int
    source_number: int
    content: str
    similarity_score: float


class ChatResponse(BaseModel):
    answer: str
    source_chunks: list[SourceChunkResponse]


class ChatMessageResponse(BaseModel):
    id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime
    source_chunks: list[SourceChunkResponse] = Field(default_factory=list, validation_alias="sources")

    model_config = ConfigDict(from_attributes=True)
