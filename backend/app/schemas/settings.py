import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    model_validator,
)

from app.core.config import ProviderId
from app.core.text import strip_nul

# segments start alphanumeric: the name becomes part of a registry URL
OLLAMA_NAME = r"^([a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*(:[a-z0-9][a-z0-9._-]*)?$"
MODEL_ID_FORMATS = {"openrouter": r"^[\w.-]+/[\w.-]+(:[\w.-]+)?$", "ollama": OLLAMA_NAME}


def with_tag(name: str) -> str:
    # Ollama lists untagged models as name:latest
    return name if ":" in name else f"{name}:latest"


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
    provider: ProviderId
    model_id: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
    display_name: DisplayName = None
    download: bool = False

    @model_validator(mode="after")
    def check_model_id(self):
        if not re.fullmatch(MODEL_ID_FORMATS[self.provider], self.model_id):
            raise ValueError(f"Not a valid {self.provider} model id")
        if self.provider == "ollama":
            self.model_id = with_tag(self.model_id)
        return self


class CustomModelPatch(BaseModel):
    display_name: DisplayName


class CustomModelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    provider: ProviderId
    model_id: str
    display_name: str | None
    context_length: int | None
    supports_tools: bool
    supports_reasoning: bool
    free: bool
    status: Literal["ready", "pulling", "error"]
    pull_progress: int | None
    pull_error: str | None
    size_bytes: int | None
    parameters: str | None
    quantization: str | None
    created_at: datetime


class CatalogModelOut(BaseModel):
    id: str
    name: str
    description: str
    context_length: int | None
    supports_tools: bool
    supports_reasoning: bool
    free: bool
    added: bool


class OllamaModelInfo(BaseModel):
    name: str
    installed: bool
    available: bool
    size_bytes: int | None
    parameters: str | None
    quantization: str | None
    family: str | None
    context_length: int | None
    capabilities: list[str] | None
    fit: Literal["good", "tight", "too_large", "unknown"]
    fit_reason: str
    host_memory_gb: float | None


class BackgroundModel(BaseModel):
    provider: ProviderId
    # empty turns the model off
    model: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]


class BackgroundModels(BaseModel):
    title: BackgroundModel
    memory: BackgroundModel
