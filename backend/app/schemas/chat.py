from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, StringConstraints


class ChatRequest(BaseModel):
    conversation_id: UUID | None = None
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    repository_id: UUID | None = None
    document_id: UUID | None = None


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


class ChatMetadata(BaseModel):
    model: str
    retrieval_count: int
    tool_calls: list[str]
    latency_ms: int
    llm_latency_ms: int
    retrieval_latency_ms: int
    prompt_tokens: int
    completion_tokens: int
    iterations: int


class ChatResponse(BaseModel):
    conversation_id: UUID
    message_id: UUID
    answer: str
    sources: list[Source]
    tool_executions: list[ToolExecutionInfo]
    metadata: ChatMetadata
