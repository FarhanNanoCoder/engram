from functools import lru_cache

from langchain_openai import ChatOpenAI

from app.agents.providers.registry import get_provider
from app.core.config import ProviderId, settings

OPENROUTER_HEADERS = {"HTTP-Referer": "http://localhost", "X-Title": "Engram"}


@lru_cache(maxsize=32)
def create_llm(provider_id: ProviderId, model: str) -> ChatOpenAI:
    provider = get_provider(provider_id)
    return ChatOpenAI(
        model=model,
        temperature=settings.llm_temperature,
        timeout=settings.llm_timeout_seconds,
        max_retries=settings.llm_max_retries,
        base_url=provider.base_url,
        api_key=provider.api_key,
        default_headers=OPENROUTER_HEADERS if provider.id == "openrouter" else None,
    )
