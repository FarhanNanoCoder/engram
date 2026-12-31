from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base


class McpOAuthEntry(Base):
    """Client registrations, tokens and pending sign-ins, as the MCP SDK's OAuth store sees them."""

    __tablename__ = "mcp_oauth_entries"

    key: Mapped[str] = mapped_column(String(128), primary_key=True)
    server_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("mcp_servers.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(32))
    value_encrypted: Mapped[str] = mapped_column(Text)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
