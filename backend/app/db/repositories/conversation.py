from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Conversation


class ConversationRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(self, title: str | None = None, user_id: str | None = None) -> Conversation:
        conversation = Conversation(title=title, user_id=user_id)
        self.session.add(conversation)
        await self.session.flush()
        return conversation

    async def get(self, conversation_id: UUID, lock: bool = False) -> Conversation | None:
        return await self.session.get(Conversation, conversation_id, with_for_update=lock)

    async def list(self, user_id: str | None = None) -> list[Conversation]:
        query = select(Conversation).order_by(Conversation.updated_at.desc())
        if user_id:
            query = query.where(Conversation.user_id == user_id)
        return list(await self.session.scalars(query))

    async def touch(self, conversation: Conversation, title: str | None = None) -> None:
        if title:
            conversation.title = title
        conversation.updated_at = datetime.now(UTC)
        await self.session.flush()

    async def delete(self, conversation: Conversation) -> None:
        await self.session.delete(conversation)
        await self.session.flush()
