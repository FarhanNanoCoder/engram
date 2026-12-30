from uuid import UUID

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.repositories import MessageRepository


async def load_history(session: AsyncSession, conversation_id: UUID) -> list[BaseMessage]:
    messages = await MessageRepository(session).list_for_conversation(
        conversation_id, limit=settings.memory_window_messages
    )
    return [HumanMessage(m.content) if m.role == "user" else AIMessage(m.content) for m in messages]
