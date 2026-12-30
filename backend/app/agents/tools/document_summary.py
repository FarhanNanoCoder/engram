from uuid import UUID

from app.agents.chains.summary_chain import SummaryChain
from app.agents.tools.base import ToolArgs, ToolContext, ToolOutcome, ToolSpec
from app.core.exceptions import ValidationError


class DocumentSummaryArgs(ToolArgs):
    document_id: UUID


def document_summary_tool(chain: SummaryChain) -> ToolSpec:
    async def execute(args: DocumentSummaryArgs, ctx: ToolContext) -> ToolOutcome:
        # a repository is a single document, so either scope allows exactly its own id
        if any(args.document_id != allowed for allowed in ctx.scope.values()):
            raise ValidationError("Document is outside the scope of this question")
        name, result = await chain.run(args.document_id, ctx.usage)
        return ToolOutcome(result.model_dump_json(), summary=f"summarized {name}")

    return ToolSpec(
        "summarize_document",
        "Summarize an indexed document: summary, key concepts and key decisions.",
        DocumentSummaryArgs,
        execute,
    )
