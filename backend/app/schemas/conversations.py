from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.text import strip_nul


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=512)

    _no_nul = field_validator("title", mode="before")(strip_nul)


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str | None
    created_at: datetime
    updated_at: datetime


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    role: str
    content: str
    meta: dict[str, Any]
    created_at: datetime


class ToolExecutionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    message_id: UUID | None
    tool_name: str
    input: dict[str, Any]
    output_summary: str | None
    status: str
    error: str | None
    duration_ms: int
    created_at: datetime


class ConversationDetail(ConversationOut):
    messages: list[MessageOut]
    tool_executions: list[ToolExecutionOut]
