from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints


class SearchRequest(BaseModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    top_k: int | None = Field(None, ge=1, le=50)
    score_threshold: float | None = Field(None, ge=0, le=1)
    document_id: UUID | None = None
    repository_id: UUID | None = None
    source_type: str | None = None
    chunk_type: str | None = None


class SearchResult(BaseModel):
    chunk_id: UUID
    document_id: UUID
    document_name: str
    source_type: str
    file_path: str
    start_line: int
    end_line: int
    chunk_type: str
    content: str
    score: float


class SearchResponse(BaseModel):
    results: list[SearchResult]
    count: int
    latency_ms: float
