from sqlalchemy import String, UniqueConstraint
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
