from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import McpServer


class McpServerRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def add(self, **fields) -> McpServer:
        server = McpServer(**fields)
        self.session.add(server)
        await self.session.flush()
        return server

    async def get(self, server_id: UUID) -> McpServer | None:
        return await self.session.get(McpServer, server_id)

    async def get_by_name(self, name: str) -> McpServer | None:
        return await self.session.scalar(select(McpServer).where(McpServer.name == name))

    async def list(self) -> list[McpServer]:
        query = select(McpServer).order_by(McpServer.created_at, McpServer.id)
        return list(await self.session.scalars(query))

    async def delete(self, server: McpServer) -> None:
        await self.session.delete(server)
        await self.session.flush()
