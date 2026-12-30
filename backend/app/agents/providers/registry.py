from dataclasses import dataclass

from app.core.config import ProviderId, settings
from app.core.exceptions import ValidationError


@dataclass(frozen=True)
class Provider:
    id: ProviderId
    label: str
    base_url: str
    api_key: str
    default_model: str


def ollama_url(path: str) -> str:
    return f"{settings.ollama_base_url.rstrip('/')}{path}"


def get_provider(provider_id: str) -> Provider:
    if provider_id == "ollama":
        return Provider(
            "ollama", "Local (Ollama)", ollama_url("/v1"), "ollama", settings.ollama_chat_model
        )
    if provider_id == "openrouter":
        return Provider(
            "openrouter",
            "OpenRouter",
            settings.openrouter_base_url.rstrip("/"),
            settings.openrouter_api_key.get_secret_value(),
            settings.openrouter_chat_model,
        )
    raise ValidationError(f"Unknown provider: {provider_id}")
