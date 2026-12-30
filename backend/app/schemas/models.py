from pydantic import BaseModel, Field

from app.core.config import ProviderId


class ModelInfo(BaseModel):
    id: str
    name: str
    context_length: int | None = None
    supports_tools: bool | None = None
    free: bool
    supports_reasoning: bool | None = None
    custom: bool = False
    display_name: str | None = None
    description: str | None = Field(None, exclude=True)  # catalog search only


class ProviderInfo(BaseModel):
    id: ProviderId
    label: str
    available: bool
    error: str | None
    default_model: str
    models: list[ModelInfo]


class ModelsResponse(BaseModel):
    default_provider: ProviderId
    embedding_model: str
    providers: list[ProviderInfo]
