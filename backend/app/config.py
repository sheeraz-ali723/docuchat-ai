from sqlalchemy.engine import URL
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str | None = None
    database_host: str = "localhost"
    postgres_db: str = "docuchat"
    postgres_user: str = "docuchat"
    postgres_password: str = "docuchat"
    jwt_secret_key: str
    access_token_expire_minutes: int = 60
    frontend_origin: str = "http://localhost:3000"
    jwt_algorithm: str = "HS256"
    aws_access_key_id: str | None = None
    aws_secret_access_key: str | None = None
    aws_region: str = "us-east-1"
    aws_s3_bucket: str | None = None
    local_upload_dir: str = "/app/uploads"
    max_upload_size_mb: int = Field(default=10, ge=1, le=10)
    gemini_api_key: str | None = None
    gemini_embedding_model: str = "gemini-embedding-001"
    gemini_chat_model: str = "gemini-3.5-flash-lite"

    model_config = SettingsConfigDict(case_sensitive=False)

    @property
    def sqlalchemy_database_url(self) -> str | URL:
        if self.database_url:
            return self.database_url
        return URL.create(
            "postgresql+psycopg2",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.database_host,
            port=5432,
            database=self.postgres_db,
        )


settings = Settings()
