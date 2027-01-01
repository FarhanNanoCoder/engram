from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from pydantic import ValidationError as ArgsError

from app.agents.usage import TokenUsage
from app.core.exceptions import ValidationError
from app.core.observability import timer
from app.retrieval.context import ContextBuilder
from app.retrieval.service import RetrievalService, SearchFilters
from app.schemas.chat import ArtifactRef
from app.schemas.search import SearchResult


class ToolArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


@dataclass
class ToolContext:
    repository_id: UUID | None = None
    document_id: UUID | None = None
    conversation_id: UUID | None = None
    usage: TokenUsage = field(default_factory=TokenUsage)
    retrieval_ms: float = 0.0
    # searches already run this turn
    searched: set[tuple] = field(default_factory=set)
    # every source shown to the model, in citation order
    sources: dict[UUID, SearchResult] = field(default_factory=dict)

    # artifacts written this turn
    artifacts: list[ArtifactRef] = field(default_factory=list)

    @property
    def scope(self) -> dict[str, UUID]:
        ids = {"repository_id": self.repository_id, "document_id": self.document_id}
        return {key: value for key, value in ids.items() if value}

    def index_of(self, result: SearchResult) -> int:
        self.sources.setdefault(result.chunk_id, result)
        return list(self.sources).index(result.chunk_id) + 1


@dataclass
class ToolOutcome:
    content_for_llm: str
    summary: str | None
    sources: list[SearchResult] = field(default_factory=list)
    error: str | None = None
    # short text for the live timeline; the summary is used when unset
    label: str | None = None
    # set when the call created or updated one
    artifact: ArtifactRef | None = None


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    args_model: type[ToolArgs]
    execute: Callable[[ToolArgs, ToolContext], Awaitable[ToolOutcome]]

    @property
    def parameters(self) -> dict:
        return self.args_model.model_json_schema()

    async def invoke(self, args: dict, ctx: ToolContext) -> ToolOutcome:
        try:
            parsed = self.args_model.model_validate(args)
        except ArgsError as exc:
            details = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
            raise ValidationError(f"Invalid arguments for {self.name}: {details}") from exc
        return await self.execute(parsed, ctx)


async def run_search(
    retrieval: RetrievalService,
    query: str,
    filters: SearchFilters,
    ctx: ToolContext,
    fallback: SearchFilters | None = None,
) -> ToolOutcome:
    # the request scope always beats whatever the model asked for
    filters = filters.model_copy(update=ctx.scope)
    note = ""
    with timer() as elapsed:
        results = await retrieval.search(query, filters=filters)
        if not results and fallback is not None:
            fallback = fallback.model_copy(update=ctx.scope)
            if fallback != filters:
                results = await retrieval.search(query, filters=fallback)
                note = "Nothing matched the requested filters; searched again without them.\n\n"
    ctx.retrieval_ms += elapsed.ms
    content, used = ContextBuilder().build(results, ctx.index_of)
    files = sorted({r.file_path for r in used})
    documents = len({r.document_id for r in used})
    return ToolOutcome(
        content_for_llm=note + (content or "No relevant content found."),
        summary=f"{len(used)} chunks from {', '.join(files)}" if used else "no results",
        sources=used,
        label=f"{len(used)} chunks from {documents} documents" if used else "no results",
    )
