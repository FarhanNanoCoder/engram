from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, SecretStr, StringConstraints

from app.core.text import strip_nul

ModelId = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, max_length=200, pattern=r"^[\w.-]+/[\w.-]+(:[\w.-]+)?$"
    ),
]
# blank means "no display name"
DisplayName = Annotated[
    Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None,
    BeforeValidator(lambda value: (strip_nul(value).strip() or None) if value else None),
]


class ProviderCredentialIn(BaseModel):
    api_key: SecretStr = Field(min_length=8, max_length=500)


class ProviderCredentialOut(BaseModel):
    provider: Literal["openrouter"]
    configured: bool
    source: Literal["database", "env"] | None
    api_key_preview: str | None
    updated_at: datetime | None


class CustomModelIn(BaseModel):
    provider: Literal["openrouter"]
    model_id: ModelId
    display_name: DisplayName = None


class CustomModelPatch(BaseModel):
    display_name: DisplayName


class CustomModelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    provider: Literal["openrouter"]
    model_id: str
    display_name: str | None
    context_length: int | None
    supports_tools: bool
    supports_reasoning: bool
    free: bool
    created_at: datetime
