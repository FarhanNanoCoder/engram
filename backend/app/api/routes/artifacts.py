from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import SessionDep, UserIdDep
from app.core.exceptions import NotFoundError
from app.core.text import strip_nul
from app.db.models import Artifact, ArtifactType
from app.db.repositories import ArtifactRepository, ConversationRepository
from app.schemas.artifacts import (
    ArtifactDetail,
    ArtifactList,
    ArtifactOut,
    ArtifactPatch,
    ArtifactVersionOut,
)

router = APIRouter(prefix="/artifacts", tags=["artifacts"])


def _out(artifact: Artifact, conversation_title: str | None) -> ArtifactOut:
    return ArtifactOut(
        id=artifact.id,
        conversation_id=artifact.conversation_id,
        conversation_title=conversation_title,
        message_id=artifact.message_id,
        title=artifact.title,
        type=artifact.type,
        language=artifact.language,
        version=artifact.current_version,
        size_bytes=artifact.size_bytes,
        created_at=artifact.created_at,
        updated_at=artifact.updated_at,
    )


async def _get_or_404(session: AsyncSession, artifact_id: UUID, lock: bool = False) -> Artifact:
    artifact = await ArtifactRepository(session).get(artifact_id, lock=lock)
    if artifact is None:
        raise NotFoundError("Artifact not found")
    return artifact


async def _with_title(session: AsyncSession, artifact: Artifact) -> ArtifactOut:
    conversation = await ConversationRepository(session).get(artifact.conversation_id)
    return _out(artifact, conversation.title if conversation else None)


@router.get("", response_model=ArtifactList)
async def list_artifacts(
    session: SessionDep,
    user_id: UserIdDep = None,
    q: str | None = Query(None, max_length=200),
    type: ArtifactType | None = None,
    conversation_id: UUID | None = None,
    sort: Literal["updated", "created", "title"] = "updated",
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    rows, total = await ArtifactRepository(session).search(
        strip_nul(q).strip() if q else None, type, conversation_id, user_id, sort, limit, offset
    )
    return ArtifactList(items=[_out(*row) for row in rows], total=total)


@router.get("/{artifact_id}", response_model=ArtifactDetail)
async def get_artifact(
    artifact_id: UUID, session: SessionDep, version: int | None = Query(None, ge=1, le=2**31 - 1)
):
    repository = ArtifactRepository(session)
    artifact = await _get_or_404(session, artifact_id)
    shown = await repository.get_version(artifact_id, version or artifact.current_version)
    if shown is None:
        raise NotFoundError("Version not found")
    item = (await _with_title(session, artifact)).model_dump()
    # version and size describe the content returned
    item.update(version=shown.version, size_bytes=len(shown.content.encode()))
    return ArtifactDetail(
        **item,
        content=shown.content,
        versions=[
            ArtifactVersionOut.model_validate(row) for row in await repository.versions(artifact_id)
        ],
    )


@router.patch("/{artifact_id}", response_model=ArtifactOut)
async def rename_artifact(artifact_id: UUID, body: ArtifactPatch, session: SessionDep):
    artifact = await _get_or_404(session, artifact_id, lock=True)
    artifact.title = body.title
    await session.commit()
    return await _with_title(session, artifact)


@router.delete("/{artifact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_artifact(artifact_id: UUID, session: SessionDep) -> None:
    await ArtifactRepository(session).delete(await _get_or_404(session, artifact_id))
    await session.commit()
