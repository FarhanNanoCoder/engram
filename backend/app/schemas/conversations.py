from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)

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


MemoryText = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=4000), BeforeValidator(strip_nul)
]


class MemoryFact(BaseModel):
    text: MemoryText
    source_message_id: UUID | None = None


class MemoryIn(BaseModel):
    summary: Annotated[str, StringConstraints(max_length=10000), BeforeValidator(strip_nul)]
    facts: list[MemoryFact] = Field(max_length=2000)
    decisions: list[MemoryText] = Field(max_length=500)
    open: list[MemoryText] = Field(max_length=500)


class MemoryUpdate(MemoryIn):
    # the version being edited; a mismatch is a conflict
    version: int | None = None


class MemoryOut(MemoryIn):
    covers_until_message_id: UUID | None
    version: int
    model: str
    edited_by_user: bool
    updated_at: datetime
