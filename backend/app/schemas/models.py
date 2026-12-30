from pydantic import BaseModel

from app.core.config import ProviderId


class ModelInfo(BaseModel):
    id: str
    name: str
    context_length: int | None = None
    supports_tools: bool | None = None
    free: bool


class ProviderInfo(BaseModel):
    id: ProviderId
    label: str
    available: bool
    error: str | None
    default_model: str
    models: list[ModelInfo]


class ModelsResponse(BaseModel):
    default_provider: ProviderId
    providers: list[ProviderInfo]
