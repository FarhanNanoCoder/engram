from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.agents.usage import TokenUsage
from app.core.observability import timer
from app.retrieval.context import ContextBuilder
from app.retrieval.service import RetrievalService, SearchFilters
from app.schemas.search import SearchResult


class ToolArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


@dataclass
class ToolContext:
    repository_id: UUID | None = None
    document_id: UUID | None = None
    usage: TokenUsage = field(default_factory=TokenUsage)
    retrieval_ms: float = 0.0
    # every source shown to the model, in citation order
    sources: dict[UUID, SearchResult] = field(default_factory=dict)

    def index_of(self, result: SearchResult) -> int:
        self.sources.setdefault(result.chunk_id, result)
        return list(self.sources).index(result.chunk_id) + 1


@dataclass
class ToolOutcome:
    content_for_llm: str
    summary: str
    sources: list[SearchResult] = field(default_factory=list)


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    args_model: type[ToolArgs]
    execute: Callable[[ToolArgs, ToolContext], Awaitable[ToolOutcome]]


async def run_search(
    retrieval: RetrievalService, query: str, filters: SearchFilters, ctx: ToolContext
) -> ToolOutcome:
    with timer() as elapsed:
        results = await retrieval.search(query, filters=filters)
    ctx.retrieval_ms += elapsed.ms
    content, used = ContextBuilder().build(results, ctx.index_of)
    files = sorted({r.file_path for r in used})
    return ToolOutcome(
        content_for_llm=content or "No relevant content found.",
        summary=f"{len(used)} chunks from {', '.join(files)}" if used else "no results",
        sources=used,
    )
