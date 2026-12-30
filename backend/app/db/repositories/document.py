from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Document


class DocumentRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(self, **fields) -> Document:
        document = Document(**fields)
        self.session.add(document)
        await self.session.flush()
        return document

    async def get(self, document_id: UUID) -> Document | None:
        return await self.session.get(Document, document_id)

    async def exists(self, document_id: UUID) -> bool:
        query = select(Document.id).where(Document.id == document_id)
        return await self.session.scalar(query) is not None

    async def get_by_hash(self, content_hash: str) -> Document | None:
        return await self.session.scalar(
            select(Document).where(Document.content_hash == content_hash)
        )

    async def list(
        self, source_type: str | None = None, status: str | None = None
    ) -> list[Document]:
        query = select(Document).order_by(Document.created_at.desc())
        if source_type:
            query = query.where(Document.source_type == source_type)
        if status:
            query = query.where(Document.status == status)
        return list(await self.session.scalars(query))

    async def update(self, document: Document, **fields) -> Document:
        for name, value in fields.items():
            setattr(document, name, value)
        await self.session.flush()
        return document

    async def delete(self, document: Document) -> None:
        await self.session.delete(document)
        await self.session.flush()
