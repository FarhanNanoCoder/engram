from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints, model_validator

from app.core.config import ProviderId
from app.core.text import strip_nul
from app.db.models.enums import ArtifactType


class ChatRequest(BaseModel):
    conversation_id: UUID | None = None
    message: (
        Annotated[
            str,
            StringConstraints(strip_whitespace=True, min_length=1, max_length=4000),
            BeforeValidator(strip_nul),
        ]
        | None
    ) = None
    retry_message_id: UUID | None = None
    repository_id: UUID | None = None
    document_id: UUID | None = None
    provider: ProviderId | None = None
    model: str | None = Field(None, max_length=200)

    @model_validator(mode="before")
    @classmethod
    def _ignore_message_on_retry(cls, data: Any) -> Any:
        if isinstance(data, dict) and data.get("retry_message_id"):
            return {k: v for k, v in data.items() if k != "message"}
        return data

    @model_validator(mode="after")
    def _check_turn(self) -> "ChatRequest":
        if self.retry_message_id is None and self.message is None:
            raise ValueError("message is required")
        if self.retry_message_id and self.conversation_id is None:
            raise ValueError("conversation_id is required to retry")
        return self


class Source(BaseModel):
    index: int
    document_id: UUID
    document: str
    location: str
    start_line: int
    end_line: int
    relevance_score: float
    snippet: str


class ToolExecutionInfo(BaseModel):
    tool: str
    status: str
    duration_ms: int
    input: dict[str, Any]
    error: str | None = None


class ThinkingTrace(BaseModel):
    type: Literal["thinking"] = "thinking"
    step: int
    text: str
    duration_ms: int = 0


class ToolTrace(BaseModel):
    type: Literal["tool"] = "tool"
    id: str
    tool: str
    status: str
    duration_ms: int = 0
    input: dict[str, Any]
    error: str | None = None
    summary: str | None = None


TraceItem = ThinkingTrace | ToolTrace


class ArtifactRef(BaseModel):
    """One create or update in a turn: the SSE `artifact` event and meta["artifacts"]."""

    artifact_id: UUID
    version: int
    title: str
    type: ArtifactType
    language: str | None = None
    action: Literal["created", "updated"]


class ContextBreakdown(BaseModel):
    system: int = 0
    tool_definitions: int = 0
    memory: int = 0
    recalled: int = 0
    history: int = 0
    artifacts: int = 0
    user_message: int = 0
    tool_calls: int = 0
    tool_results: int = 0
    completion: int = 0

    @property
    def total(self) -> int:
        return sum(self.model_dump().values())


class ContextUsage(BaseModel):
    context_window: int | None
    used_tokens: int
    breakdown: ContextBreakdown
    history_messages_included: int
    history_messages_total: int
    memory_window: int
    memory_version: int | None = None
    recalled_messages: int = 0
    retrieved_chunks: int
    estimated: bool = True


class ChatMetadata(BaseModel):
    provider: str
    model: str
    retrieval_count: int
    tool_calls: list[str]
    latency_ms: int
    llm_latency_ms: int
    retrieval_latency_ms: int
    prompt_tokens: int
    completion_tokens: int
    iterations: int
    context: ContextUsage | None = None


class ChatResponse(BaseModel):
    conversation_id: UUID
    message_id: UUID
    answer: str
    sources: list[Source]
    tool_executions: list[ToolExecutionInfo]
    metadata: ChatMetadata
    trace: list[TraceItem] = []
    stopped: bool = False
