from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.db.models.enums import DocumentStatus, SourceType
from app.schemas.ingestion import JobOut


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    source_type: SourceType
    source_ref: str
    content_hash: str
    status: DocumentStatus
    chunk_count: int
    error_message: str | None
    meta: dict[str, Any]
    created_at: datetime
    updated_at: datetime
    ingested_at: datetime | None
    latest_job: JobOut | None = None


class UploadResponse(BaseModel):
    document: DocumentOut
    job: JobOut | None
    duplicate: bool


class GithubRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    branch: str | None = Field(default=None, max_length=255)
