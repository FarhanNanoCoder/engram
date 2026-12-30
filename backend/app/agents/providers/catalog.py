import asyncio
import time
from typing import get_args

import httpx

from app.agents.providers.registry import Provider, get_provider, ollama_url
from app.core.config import ProviderId, settings
from app.core.exceptions import UpstreamError, ValidationError
from app.schemas.models import ModelInfo, ModelsResponse, ProviderInfo

OLLAMA_TIMEOUT = 3.0
OPENROUTER_TIMEOUT = 15.0
OPENROUTER_TTL = 600

OPEN_VENDORS = {
    "qwen", "meta-llama", "deepseek", "mistralai", "nousresearch", "moonshotai", "z-ai", "thudm",
    "nvidia", "ibm-granite", "allenai",
}  # fmt: skip
# vendors that also sell closed models: only these families are open-weight
OPEN_FAMILIES = ("google/gemma", "microsoft/phi", "openai/gpt-oss")

_openrouter_cache: tuple[float, list[ModelInfo]] | None = None


def clear_openrouter_cache() -> None:
    global _openrouter_cache
    _openrouter_cache = None


def parse_ollama_models(payload: dict) -> list[ModelInfo]:
    names = sorted(m["name"] for m in payload["models"] if "embed" not in m["name"].lower())
    return [
        ModelInfo(id=name, name=name, context_length=settings.ollama_context_length, free=True)
        for name in names
    ]


def _is_open_weight(model_id: str) -> bool:
    return model_id.split("/")[0] in OPEN_VENDORS or model_id.startswith(OPEN_FAMILIES)


def _is_free(model: dict) -> bool:
    if model["id"].endswith(":free"):
        return True
    pricing = model.get("pricing") or {}
    return all(float(pricing.get(key, -1)) == 0 for key in ("prompt", "completion"))


def parse_openrouter_models(payload: dict) -> list[ModelInfo]:
    models = [
        ModelInfo(
            id=m["id"],
            name=m.get("name") or m["id"],
            context_length=m.get("context_length"),
            supports_tools=True,
            free=_is_free(m),
        )
        for m in payload["data"]
        if _is_open_weight(m["id"]) and "tools" in (m.get("supported_parameters") or [])
    ]
    return sorted(models, key=lambda m: (not m.free, m.name.lower()))


async def _get_json(url: str, timeout: float, headers: dict | None = None) -> dict:
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()
        return response.json()


async def list_ollama_models() -> list[ModelInfo]:
    try:
        return parse_ollama_models(await _get_json(ollama_url("/api/tags"), OLLAMA_TIMEOUT))
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        raise UpstreamError(f"Ollama is unreachable at {settings.ollama_base_url}") from exc


async def list_openrouter_models() -> list[ModelInfo]:
    global _openrouter_cache
    provider = await get_provider("openrouter")
    if not provider.api_key:
        raise UpstreamError("No OpenRouter API key configured — add one in Settings")
    if _openrouter_cache and time.monotonic() < _openrouter_cache[0]:
        return _openrouter_cache[1]
    try:
        payload = await _get_json(
            f"{provider.base_url}/models",
            OPENROUTER_TIMEOUT,
            {"Authorization": f"Bearer {provider.api_key}"},
        )
        models = parse_openrouter_models(payload)
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        raise UpstreamError("Could not load the OpenRouter model list") from exc
    _openrouter_cache = (time.monotonic() + OPENROUTER_TTL, models)
    return models


async def list_models(provider: Provider) -> list[ModelInfo]:
    if provider.id == "ollama":
        return await list_ollama_models()
    return await list_openrouter_models()


async def _describe(provider_id: ProviderId) -> ProviderInfo:
    provider = await get_provider(provider_id)
    models, error = [], None
    try:
        models = await list_models(provider)
    except UpstreamError as exc:
        error = exc.message
    return ProviderInfo(
        id=provider.id,
        label=provider.label,
        available=error is None,
        error=error,
        default_model=provider.default_model,
        models=models,
    )


async def catalog() -> ModelsResponse:
    providers = await asyncio.gather(*map(_describe, get_args(ProviderId)))
    return ModelsResponse(default_provider=settings.llm_provider, providers=providers)


async def resolve(provider_id: str | None, model: str | None) -> tuple[ProviderId, str]:
    provider = await get_provider(provider_id or settings.llm_provider)
    model = model or provider.default_model
    try:
        models = await list_models(provider)
    except UpstreamError as exc:
        raise ValidationError(f"Provider {provider.id} is unavailable: {exc.message}") from exc
    if all(m.id != model for m in models):
        raise ValidationError(f"Model {model} is not available from provider {provider.id}")
    return provider.id, model


async def context_window(provider_id: ProviderId, model: str) -> int | None:
    if provider_id == "ollama":
        return settings.ollama_context_length
    try:
        models = await list_openrouter_models()
    except UpstreamError:
        return None
    return next((m.context_length for m in models if m.id == model), None)
