from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ToolExecution


class ToolExecutionRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def add(
        self,
        conversation_id: UUID,
        tool_name: str,
        input: dict,
        status: str,
        duration_ms: int,
        output_summary: str | None = None,
        error: str | None = None,
        message_id: UUID | None = None,
    ) -> ToolExecution:
        execution = ToolExecution(
            conversation_id=conversation_id,
            tool_name=tool_name,
            input=input,
            status=status,
            duration_ms=duration_ms,
            output_summary=output_summary,
            error=error,
            message_id=message_id,
        )
        self.session.add(execution)
        await self.session.flush()
        return execution

    async def delete_for_message(self, message_id: UUID) -> None:
        await self.session.execute(
            delete(ToolExecution).where(ToolExecution.message_id == message_id)
        )

    async def list_for_conversation(self, conversation_id: UUID) -> list[ToolExecution]:
        query = (
            select(ToolExecution)
            .where(ToolExecution.conversation_id == conversation_id)
            .order_by(ToolExecution.created_at)
        )
        return list(await self.session.scalars(query))
