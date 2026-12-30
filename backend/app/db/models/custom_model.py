from sqlalchemy import BigInteger, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base, TimestampMixin, UUIDMixin


class CustomModel(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "custom_models"
    __table_args__ = (UniqueConstraint("provider", "model_id"),)

    provider: Mapped[str] = mapped_column(String(32))
    model_id: Mapped[str] = mapped_column(String(200))
    display_name: Mapped[str | None] = mapped_column(String(200))
    context_length: Mapped[int | None]
    supports_tools: Mapped[bool]
    supports_reasoning: Mapped[bool]
    free: Mapped[bool]
    status: Mapped[str] = mapped_column(String(16), default="ready", server_default="ready")
    pull_progress: Mapped[int | None]
    pull_error: Mapped[str | None] = mapped_column(Text)
    size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    parameters: Mapped[str | None] = mapped_column(Text)
    quantization: Mapped[str | None] = mapped_column(Text)
