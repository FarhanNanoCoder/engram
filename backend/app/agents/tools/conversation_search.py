from pydantic import Field

from app.agents.tools.base import ToolArgs, ToolContext, ToolOutcome, ToolSpec
from app.core.config import settings
from app.db.models import Message
from app.db.repositories import MessageRepository
from app.db.session import SessionLocal
from app.retrieval import conversation_index

NOTHING = "No earlier messages in this conversation match."


class ConversationSearchArgs(ToolArgs):
    query: str = Field(min_length=1, max_length=2000)
    limit: int | None = Field(default=None, ge=1, le=10)


def _excerpt(message: Message, chunk: int) -> str:
    text = conversation_index.chunk_text(message.content, chunk)
    start = conversation_index.chunk_start(chunk)
    before = "... " if start else ""
    after = " ..." if start + len(text) < len(message.content) else ""
    return (
        f"[msg {str(message.id)[:8]} · {message.role} · {message.created_at:%Y-%m-%d}]\n"
        f"{before}{text}{after}"
    )


def conversation_search_tool() -> ToolSpec:
    async def execute(args: ConversationSearchArgs, ctx: ToolContext) -> ToolOutcome:
        hits = []
        if ctx.conversation_id:
            hits = await conversation_index.search_hits(
                ctx.conversation_id, args.query, args.limit or settings.recall_top_k
            )
        messages = []
        if hits:
            async with SessionLocal() as session:
                messages = await MessageRepository(session).list_by_ids(
                    ctx.conversation_id, [hit.message_id for hit in hits]
                )
        if not messages:
            return ToolOutcome(NOTHING, "no results", label="no results")
        chunks = {hit.message_id: hit.chunk for hit in hits}
        found = f"{len(messages)} earlier messages"
        content = "\n\n".join(_excerpt(m, chunks[m.id]) for m in messages)
        return ToolOutcome(content, found, label=found)

    return ToolSpec(
        "search_conversation",
        "Search earlier messages of this chat. Use it for exact earlier details (values, names, "
        "numbers, code) that are not visible in the recent messages or memory.",
        ConversationSearchArgs,
        execute,
    )
