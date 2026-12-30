from uuid import UUID

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.citations import strip_dangling_citations
from app.core.config import settings
from app.db.repositories import MessageRepository


async def load_history(session: AsyncSession, conversation_id: UUID) -> list[BaseMessage]:
    messages = await MessageRepository(session).list_for_conversation(
        conversation_id, limit=settings.memory_window_messages
    )
    # old [n] markers number an earlier turn's sources; drop them so they cannot be reused
    return [
        HumanMessage(m.content)
        if m.role == "user"
        else AIMessage(strip_dangling_citations(m.content, 0))
        for m in messages
    ]
