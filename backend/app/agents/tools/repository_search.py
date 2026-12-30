from uuid import UUID

from pydantic import Field

from app.agents.tools.base import ToolArgs, ToolContext, ToolOutcome, ToolSpec, run_search
from app.retrieval.service import RetrievalService, SearchFilters


class RepositorySearchArgs(ToolArgs):
    repository_id: UUID
    query: str = Field(min_length=1, max_length=2000)


def repository_search_tool(retrieval: RetrievalService) -> ToolSpec:
    async def execute(args: RepositorySearchArgs, ctx: ToolContext) -> ToolOutcome:
        filters = SearchFilters(repository_id=args.repository_id)
        return await run_search(retrieval, args.query, filters, ctx)

    return ToolSpec(
        "search_repository",
        "Search the files of one indexed repository; returns code snippets with paths and lines.",
        RepositorySearchArgs,
        execute,
    )
