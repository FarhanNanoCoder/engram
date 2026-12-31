from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Message


class MessageRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def add(
        self, conversation_id: UUID, role: str, content: str, meta: dict | None = None
    ) -> Message:
        message = Message(
            conversation_id=conversation_id, role=role, content=content, meta=meta or {}
        )
        self.session.add(message)
        await self.session.flush()
        return message

    async def get(self, message_id: UUID) -> Message | None:
        return await self.session.get(Message, message_id)

    async def list_by_ids(self, conversation_id: UUID, ids: list[UUID]) -> list[Message]:
        query = (
            select(Message)
            .where(Message.conversation_id == conversation_id, Message.id.in_(ids))
            .order_by(Message.created_at)
        )
        return list(await self.session.scalars(query))

    async def list_for_conversation(
        self, conversation_id: UUID, limit: int | None = None
    ) -> list[Message]:
        query = (
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at.desc())
            .limit(limit)
        )
        return list(await self.session.scalars(query))[::-1]

    async def count(self, conversation_id: UUID) -> int:
        query = select(func.count()).where(Message.conversation_id == conversation_id)
        return await self.session.scalar(query)
