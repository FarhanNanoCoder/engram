from uuid import UUID

from sqlalchemy import delete, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import DocumentChunk


class ChunkRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def replace_for_document(self, document_id: UUID, chunks: list[dict]) -> None:
        await self.delete_for_document(document_id)
        if chunks:
            await self.session.execute(
                insert(DocumentChunk), [{**chunk, "document_id": document_id} for chunk in chunks]
            )

    async def list_for_document(self, document_id: UUID) -> list[DocumentChunk]:
        query = (
            select(DocumentChunk)
            .where(DocumentChunk.document_id == document_id)
            .order_by(DocumentChunk.sequence)
        )
        return list(await self.session.scalars(query))

    async def delete_for_document(self, document_id: UUID) -> None:
        await self.session.execute(
            delete(DocumentChunk).where(DocumentChunk.document_id == document_id)
        )
