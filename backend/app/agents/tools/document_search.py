from typing import Literal
from uuid import UUID

from pydantic import Field

from app.agents.tools.base import ToolArgs, ToolContext, ToolOutcome, ToolSpec, run_search
from app.retrieval.service import RetrievalService, SearchFilters


class DocumentSearchArgs(ToolArgs):
    query: str = Field(min_length=1, max_length=2000)
    document_id: UUID | None = None
    source_type: Literal["pdf", "markdown", "text", "code", "github"] | None = None


def document_search_tool(retrieval: RetrievalService) -> ToolSpec:
    async def execute(args: DocumentSearchArgs, ctx: ToolContext) -> ToolOutcome:
        filters = SearchFilters(
            document_id=None if ctx.scope else args.document_id,
            source_type=args.source_type,
        )
        # filters the model chose itself may be dropped if they match nothing
        return await run_search(retrieval, args.query, filters, ctx, fallback=SearchFilters())

    return ToolSpec(
        "search_documentation",
        "Semantic search over indexed documentation and source code.",
        DocumentSearchArgs,
        execute,
    )
