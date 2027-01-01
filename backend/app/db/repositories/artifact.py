from uuid import UUID

from sqlalchemy import Row, and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Artifact, ArtifactVersion, Conversation

# shorter queries would match the content of nearly everything
CONTENT_SEARCH_MIN_CHARS = 3
SORTS = {
    "updated": Artifact.updated_at.desc(),
    "created": Artifact.created_at.desc(),
    "title": func.lower(Artifact.title),
}


class ArtifactRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(
        self,
        conversation_id: UUID,
        title: str,
        type: str,
        content: str,
        language: str | None = None,
    ) -> Artifact:
        artifact = Artifact(
            conversation_id=conversation_id,
            title=title,
            type=type,
            language=language,
            current_version=1,
            size_bytes=len(content.encode()),
        )
        self.session.add(artifact)
        await self.session.flush()
        self.session.add(ArtifactVersion(artifact_id=artifact.id, version=1, content=content))
        await self.session.flush()
        return artifact

    async def add_version(
        self, artifact: Artifact, content: str, title: str | None = None
    ) -> Artifact:
        """`artifact` must be locked (get(lock=True)), or two updates pick the same number."""
        artifact.current_version += 1
        artifact.size_bytes = len(content.encode())
        artifact.title = title or artifact.title
        self.session.add(
            ArtifactVersion(
                artifact_id=artifact.id, version=artifact.current_version, content=content
            )
        )
        await self.session.flush()
        return artifact

    async def get(self, artifact_id: UUID, lock: bool = False) -> Artifact | None:
        return await self.session.get(Artifact, artifact_id, with_for_update=lock)

    async def get_version(self, artifact_id: UUID, version: int) -> ArtifactVersion | None:
        return await self.session.get(ArtifactVersion, (artifact_id, version))

    async def versions(self, artifact_id: UUID) -> list[Row]:
        """Without the content, oldest first."""
        query = (
            select(ArtifactVersion.version, ArtifactVersion.created_at, ArtifactVersion.message_id)
            .where(ArtifactVersion.artifact_id == artifact_id)
            .order_by(ArtifactVersion.version)
        )
        return list(await self.session.execute(query))

    async def list_recent(self, conversation_id: UUID, limit: int) -> list[Artifact]:
        query = (
            select(Artifact)
            .where(Artifact.conversation_id == conversation_id)
            .order_by(Artifact.updated_at.desc())
            .limit(limit)
        )
        return list(await self.session.scalars(query))

    async def search(
        self,
        q: str | None = None,
        type: str | None = None,
        conversation_id: UUID | None = None,
        user_id: str | None = None,
        sort: str = "updated",
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[Artifact, str | None]], int]:
        """A page of (artifact, conversation title) and the number of matches."""
        query = select(Artifact, Conversation.title).join(
            Conversation, Conversation.id == Artifact.conversation_id
        )
        if type:
            query = query.where(Artifact.type == type)
        if conversation_id:
            query = query.where(Artifact.conversation_id == conversation_id)
        if user_id:
            query = query.where(Conversation.user_id == user_id)
        if q:
            matches = Artifact.title.icontains(q, autoescape=True)
            if len(q) >= CONTENT_SEARCH_MIN_CHARS:
                # ponytail: unindexed ILIKE over current versions; pg_trgm when it gets slow
                query = query.join(
                    ArtifactVersion,
                    and_(
                        ArtifactVersion.artifact_id == Artifact.id,
                        ArtifactVersion.version == Artifact.current_version,
                    ),
                )
                matches = or_(matches, ArtifactVersion.content.icontains(q, autoescape=True))
            query = query.where(matches)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        page = query.order_by(SORTS[sort], Artifact.id).limit(limit).offset(offset)
        return [tuple(row) for row in await self.session.execute(page)], total

    async def link_message(self, message_id: UUID, touched: list[tuple[UUID, int]]) -> None:
        """Set the answer on the (artifact id, version) pairs a turn wrote."""
        for artifact_id, version in touched:
            await self.session.execute(
                update(Artifact).where(Artifact.id == artifact_id).values(message_id=message_id)
            )
            await self.session.execute(
                update(ArtifactVersion)
                .where(
                    ArtifactVersion.artifact_id == artifact_id, ArtifactVersion.version == version
                )
                .values(message_id=message_id)
            )

    async def delete(self, artifact: Artifact) -> None:
        await self.session.delete(artifact)
        await self.session.flush()
