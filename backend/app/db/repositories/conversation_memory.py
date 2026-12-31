from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ConversationMemory


class ConversationMemoryRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get(self, conversation_id: UUID) -> ConversationMemory | None:
        return await self.session.get(ConversationMemory, conversation_id)

    async def create(self, conversation_id: UUID) -> ConversationMemory:
        memory = ConversationMemory(
            conversation_id=conversation_id,
            summary="",
            facts=[],
            decisions=[],
            open_items=[],
            version=0,
            model="",
            edited_by_user=False,
        )
        self.session.add(memory)
        return memory
