from uuid import UUID

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.citations import strip_dangling_citations
from app.agents.tool_markup import strip_tool_markup
from app.core.config import settings
from app.db.models import Message
from app.db.repositories import MessageRepository


async def load_history(session: AsyncSession, conversation_id: UUID) -> list[BaseMessage]:
    messages = await MessageRepository(session).list_for_conversation(
        conversation_id, limit=settings.memory_window_messages
    )
    return as_history(messages)


def as_history(messages: list[Message]) -> list[BaseMessage]:
    # old [n] markers belong to earlier turns; old replies may hold raw tool-call markup
    return [
        HumanMessage(m.content)
        if m.role == "user"
        else AIMessage(strip_dangling_citations(strip_tool_markup(m.content), 0) or "(no answer)")
        for m in messages
    ]
