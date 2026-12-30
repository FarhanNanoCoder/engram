from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.models.base import Base, TimestampMixin, UUIDMixin


class Document(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "documents"

    name: Mapped[str] = mapped_column(String(512))
    source_type: Mapped[str] = mapped_column(String(32))
    source_ref: Mapped[str] = mapped_column(String(2048))
    file_path: Mapped[str | None] = mapped_column(String(2048))
    content_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(32), index=True)
    chunk_count: Mapped[int] = mapped_column(default=0, server_default="0")
    meta: Mapped[dict[str, Any]] = mapped_column(default=dict, server_default="{}")
    error_message: Mapped[str | None] = mapped_column(Text)
    ingested_at: Mapped[datetime | None]

    jobs: Mapped[list["IngestionJob"]] = relationship(
        order_by="IngestionJob.created_at",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )
    chunks: Mapped[list["DocumentChunk"]] = relationship(
        order_by="DocumentChunk.sequence",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )


class IngestionJob(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "ingestion_jobs"
    __table_args__ = (Index("ix_ingestion_jobs_status_created_at", "status", "created_at"),)

    document_id: Mapped[UUID] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(32))
    stage: Mapped[str | None] = mapped_column(String(32))
    retry_count: Mapped[int] = mapped_column(default=0, server_default="0")
    max_retries: Mapped[int]
    error_message: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]


class DocumentChunk(UUIDMixin, Base):
    __tablename__ = "document_chunks"

    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    sequence: Mapped[int]
    content_hash: Mapped[str] = mapped_column(String(64))
    file_path: Mapped[str | None] = mapped_column(String(2048))
    start_line: Mapped[int | None]
    end_line: Mapped[int | None]
    chunk_type: Mapped[str] = mapped_column(String(32))
