from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, ConfigDict, StringConstraints

from app.core.text import strip_nul
from app.db.models.enums import ArtifactType

Title = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=200),
    BeforeValidator(strip_nul),
]


class ArtifactOut(BaseModel):
    id: UUID
    conversation_id: UUID
    conversation_title: str | None
    message_id: UUID | None
    title: str
    type: ArtifactType
    language: str | None
    version: int
    size_bytes: int
    created_at: datetime
    updated_at: datetime


class ArtifactList(BaseModel):
    items: list[ArtifactOut]
    total: int


class ArtifactVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    version: int
    created_at: datetime
    message_id: UUID | None


class ArtifactDetail(ArtifactOut):
    content: str
    versions: list[ArtifactVersionOut]


class ArtifactPatch(BaseModel):
    title: Title
