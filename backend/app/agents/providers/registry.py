from dataclasses import dataclass, field

from app.agents.providers.credentials import openrouter_credential
from app.core.config import ProviderId, settings
from app.core.exceptions import ValidationError


@dataclass(frozen=True)
class Provider:
    id: ProviderId
    label: str
    base_url: str
    api_key: str = field(repr=False)
    default_model: str


def ollama_url(path: str) -> str:
    return f"{settings.ollama_base_url.rstrip('/')}{path}"


async def get_provider(provider_id: str) -> Provider:
    if provider_id == "ollama":
        return Provider(
            "ollama", "Local (Ollama)", ollama_url("/v1"), "ollama", settings.ollama_chat_model
        )
    if provider_id == "openrouter":
        credential = await openrouter_credential()
        return Provider(
            "openrouter",
            "OpenRouter",
            settings.openrouter_base_url.rstrip("/"),
            credential.api_key if credential else "",
            settings.openrouter_chat_model,
        )
    raise ValidationError(f"Unknown provider: {provider_id}")
