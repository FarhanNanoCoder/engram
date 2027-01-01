from uuid import UUID

from pydantic import ConfigDict, Field, field_validator

from app.agents.budget import TRUNCATED
from app.agents.tools.base import ToolArgs, ToolContext, ToolOutcome, ToolSpec
from app.core.config import settings
from app.core.exceptions import NotFoundError, ValidationError
from app.core.text import strip_nul
from app.db.models import Artifact, ArtifactType
from app.db.repositories import ArtifactRepository
from app.db.session import SessionLocal
from app.schemas.chat import ArtifactRef


class _WriteArgs(ToolArgs):
    # content is stored as written; leading whitespace matters in code
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)

    content: str = Field(min_length=1, description="The complete content, never a fragment or diff")

    @field_validator("content")
    @classmethod
    def _check_content(cls, value: str) -> str:
        value = strip_nul(value)
        if not value.strip():
            raise ValueError("content is empty")
        if len(value.encode()) > settings.artifact_max_bytes:
            raise ValueError(f"content is over {settings.artifact_max_bytes} bytes")
        if TRUNCATED.strip() in value:
            raise ValueError("content was cut off; send the complete content")
        return value

    @field_validator("title", "language", check_fields=False)
    @classmethod
    def _one_line(cls, value: str | None) -> str | None:
        return " ".join(strip_nul(value).split()) or None if value else None


class CreateArtifactArgs(_WriteArgs):
    title: str = Field(min_length=1, max_length=200)
    type: ArtifactType
    language: str | None = Field(None, max_length=64, description="For type code, e.g. python")


class UpdateArtifactArgs(_WriteArgs):
    artifact_id: UUID
    title: str | None = Field(None, max_length=200, description="Only to rename it")


class GetArtifactArgs(ToolArgs):
    artifact_id: UUID
    version: int | None = Field(None, ge=1, le=2**31 - 1)


async def _owned(
    repository: ArtifactRepository, artifact_id: UUID, ctx: ToolContext, lock: bool = False
) -> Artifact:
    artifact = await repository.get(artifact_id, lock=lock)
    if artifact is None or artifact.conversation_id != ctx.conversation_id:
        raise NotFoundError("Artifact not found in this chat")
    return artifact


def _written(artifact: Artifact, action: str) -> ToolOutcome:
    summary = (
        f"{action.title()} artifact {artifact.id} v{artifact.current_version}: {artifact.title}"
    )
    ref = ArtifactRef(
        artifact_id=artifact.id,
        version=artifact.current_version,
        title=artifact.title,
        type=artifact.type,
        language=artifact.language,
        action=action,
    )
    label = f"{artifact.title} v{artifact.current_version}"
    return ToolOutcome(summary, summary, label=label, artifact=ref)


def artifact_tools() -> list[ToolSpec]:
    async def create(args: CreateArtifactArgs, ctx: ToolContext) -> ToolOutcome:
        if ctx.conversation_id is None or not args.title:
            raise ValidationError("A chat and a title are required")
        async with SessionLocal() as session:
            artifact = await ArtifactRepository(session).create(
                ctx.conversation_id, args.title, args.type, args.content, args.language
            )
            await session.commit()
        return _written(artifact, "created")

    async def update(args: UpdateArtifactArgs, ctx: ToolContext) -> ToolOutcome:
        async with SessionLocal() as session:
            repository = ArtifactRepository(session)
            artifact = await _owned(repository, args.artifact_id, ctx, lock=True)
            await repository.add_version(artifact, args.content, args.title)
            await session.commit()
        return _written(artifact, "updated")

    async def get(args: GetArtifactArgs, ctx: ToolContext) -> ToolOutcome:
        async with SessionLocal() as session:
            repository = ArtifactRepository(session)
            artifact = await _owned(repository, args.artifact_id, ctx)
            version = args.version or artifact.current_version
            found = await repository.get_version(artifact.id, version)
        if found is None:
            raise NotFoundError("Version not found")
        label = f"{artifact.title} v{version}"
        return ToolOutcome(found.content, f"Read artifact {label}", label=label)

    return [
        ToolSpec(
            "create_artifact",
            "Save a substantial, self-contained output the user will view or reuse, shown in a "
            "side panel: an HTML page, SVG image, mermaid diagram, markdown document or a code "
            "file over about 20 lines. Not for short snippets or ordinary answers. HTML must be "
            "a single self-contained file (inline CSS and JS). For mermaid, content is the "
            "diagram source only, without code fences.",
            CreateArtifactArgs,
            create,
        ),
        ToolSpec(
            "update_artifact",
            "Replace the content of an artifact of this chat, saving a new version. Send the "
            "complete new content; read it with get_artifact first.",
            UpdateArtifactArgs,
            update,
        ),
        ToolSpec(
            "get_artifact",
            "Read the content of an artifact of this chat, for example before editing it.",
            GetArtifactArgs,
            get,
        ),
    ]
