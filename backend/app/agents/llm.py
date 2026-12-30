from functools import lru_cache

from langchain_core.outputs import ChatGenerationChunk
from langchain_openai import ChatOpenAI

from app.agents.providers.catalog import needs_reasoning_opt_in
from app.agents.providers.registry import Provider, get_provider
from app.core.config import ProviderId, settings

OPENROUTER_HEADERS = {"HTTP-Referer": "http://localhost", "X-Title": "Engram"}


class ReasoningChatOpenAI(ChatOpenAI):
    """ChatOpenAI drops the reasoning delta that Ollama and OpenRouter stream; keep it."""

    def _convert_chunk_to_generation_chunk(
        self, chunk: dict, default_chunk_class: type, base_generation_info: dict | None
    ) -> ChatGenerationChunk | None:
        generation = super()._convert_chunk_to_generation_chunk(
            chunk, default_chunk_class, base_generation_info
        )
        choices = chunk.get("choices")
        if generation is not None and choices:
            delta = choices[0].get("delta") or {}
            if reasoning := delta.get("reasoning") or delta.get("reasoning_content"):
                generation.message.additional_kwargs["reasoning_content"] = reasoning
        return generation


# the provider carries the API key, so a changed key builds a new client
@lru_cache(maxsize=32)
def _client(provider: Provider, model: str, enable_reasoning: bool) -> ChatOpenAI:
    return ReasoningChatOpenAI(
        model=model,
        stream_usage=True,
        temperature=settings.llm_temperature,
        timeout=settings.llm_timeout_seconds,
        max_retries=settings.llm_max_retries,
        base_url=provider.base_url,
        api_key=provider.api_key,
        default_headers=OPENROUTER_HEADERS if provider.id == "openrouter" else None,
        # OpenRouter returns reasoning by default, except for models where it is off until asked
        extra_body={"reasoning": {"enabled": True}} if enable_reasoning else None,
    )


async def create_llm(provider_id: ProviderId, model: str) -> ChatOpenAI:
    enable = provider_id == "openrouter" and await needs_reasoning_opt_in(model)
    return _client(await get_provider(provider_id), model, enable)


def clear_llm_cache() -> None:
    _client.cache_clear()
