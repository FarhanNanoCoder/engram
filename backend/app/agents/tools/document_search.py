from uuid import UUID

from pydantic import Field

from app.agents.tools.base import ToolArgs, ToolContext, ToolOutcome, ToolSpec, run_search
from app.db.models.enums import SourceType
from app.retrieval.service import RetrievalService, SearchFilters


class DocumentSearchArgs(ToolArgs):
    query: str = Field(min_length=1, max_length=2000)
    document_id: UUID | None = None
    source_type: SourceType | None = None


def document_search_tool(retrieval: RetrievalService) -> ToolSpec:
    async def execute(args: DocumentSearchArgs, ctx: ToolContext) -> ToolOutcome:
        filters = SearchFilters(
            document_id=args.document_id or ctx.document_id,
            repository_id=ctx.repository_id,
            source_type=args.source_type.value if args.source_type else None,
        )
        return await run_search(retrieval, args.query, filters, ctx)

    return ToolSpec(
        "search_documentation",
        "Semantic search over indexed documentation and source code.",
        DocumentSearchArgs,
        execute,
    )
