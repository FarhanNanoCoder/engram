from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base, TimestampMixin, UUIDMixin
from app.db.models.enums import ArtifactType


class Artifact(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "artifacts"
    __table_args__ = (
        CheckConstraint(
            f"type IN ({', '.join(repr(t.value) for t in ArtifactType)})", name="ck_artifacts_type"
        ),
        Index("ix_artifacts_conversation_id", "conversation_id"),
        Index("ix_artifacts_type", "type"),
        Index("ix_artifacts_updated_at", text("updated_at DESC")),
        Index("ix_artifacts_lower_title", text("lower(title)")),
    )

    conversation_id: Mapped[UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE")
    )
    # the latest answer that created or updated it
    message_id: Mapped[UUID | None] = mapped_column(ForeignKey("messages.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(512))
    type: Mapped[str] = mapped_column(String(16))
    language: Mapped[str | None] = mapped_column(String(64))
    current_version: Mapped[int]
    size_bytes: Mapped[int]


class ArtifactVersion(Base):
    __tablename__ = "artifact_versions"

    artifact_id: Mapped[UUID] = mapped_column(
        ForeignKey("artifacts.id", ondelete="CASCADE"), primary_key=True
    )
    version: Mapped[int] = mapped_column(primary_key=True)
    content: Mapped[str] = mapped_column(Text)
    message_id: Mapped[UUID | None] = mapped_column(ForeignKey("messages.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
