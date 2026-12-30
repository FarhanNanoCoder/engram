import asyncio
import time
from typing import NamedTuple, get_args

import httpx
from sqlalchemy.exc import SQLAlchemyError

from app.agents.providers import ollama
from app.agents.providers.registry import Provider, get_provider, ollama_url
from app.core.config import ProviderId, settings
from app.core.exceptions import AppError, UpstreamError, ValidationError
from app.core.logging import get_logger
from app.db.models import CustomModel
from app.db.repositories import CustomModelRepository
from app.db.session import SessionLocal
from app.schemas.models import ModelInfo, ModelsResponse, ProviderInfo

log = get_logger(__name__)
OLLAMA_TIMEOUT = 3.0
OPENROUTER_TIMEOUT = 15.0
OPENROUTER_TTL = 600

OPEN_VENDORS = {
    "qwen", "meta-llama", "deepseek", "mistralai", "nousresearch", "moonshotai", "z-ai", "thudm",
    "nvidia", "ibm-granite", "allenai",
}  # fmt: skip
# vendors that also sell closed models: only these families are open-weight
OPEN_FAMILIES = ("google/gemma", "microsoft/phi", "openai/gpt-oss")

CAPABILITIES = ("context_length", "supports_tools", "supports_reasoning", "free")


class OpenRouterCatalog(NamedTuple):
    models: dict[str, ModelInfo]  # everything OpenRouter offers
    open_weight: list[ModelInfo]  # the default picker list
    reasoning_opt_in: set[str]  # reasoning models that stay silent unless asked


_openrouter_cache: tuple[float, OpenRouterCatalog] | None = None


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


def _model_info(model: dict) -> ModelInfo:
    parameters = model.get("supported_parameters") or []
    return ModelInfo(
        id=model["id"],
        name=model.get("name") or model["id"],
        context_length=model.get("context_length"),
        supports_tools="tools" in parameters,
        supports_reasoning="reasoning" in parameters,
        free=_is_free(model),
        description=model.get("description"),
    )


def parse_openrouter_catalog(payload: dict) -> OpenRouterCatalog:
    models = {m["id"]: _model_info(m) for m in payload["data"]}
    open_weight = [m for m in models.values() if m.supports_tools and _is_open_weight(m.id)]
    return OpenRouterCatalog(
        models,
        sorted(open_weight, key=lambda m: (not m.free, m.name.lower())),
        {
            m["id"]
            for m in payload["data"]
            if (m.get("reasoning") or {}).get("default_enabled") is False
        },
    )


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


async def custom_models() -> list[CustomModel]:
    async with SessionLocal() as session:
        return await CustomModelRepository(session).list()


async def _custom_model(provider_id: str, model_id: str) -> CustomModel | None:
    key = (provider_id, model_id)
    return next((m for m in await custom_models() if (m.provider, m.model_id) == key), None)


async def _refresh_custom_models(models: dict[str, ModelInfo]) -> None:
    try:
        async with SessionLocal() as session:
            for row in await CustomModelRepository(session).list():
                if row.provider == "openrouter" and (info := models.get(row.model_id)):
                    # unchanged values issue no UPDATE
                    for name in CAPABILITIES:
                        setattr(row, name, getattr(info, name))
            await session.commit()
    except (SQLAlchemyError, OSError):
        log.warning("custom_model_refresh_failed", exc_info=True)


async def _openrouter_catalog() -> OpenRouterCatalog:
    global _openrouter_cache
    provider = await get_provider("openrouter")
    if _openrouter_cache and time.monotonic() < _openrouter_cache[0]:
        return _openrouter_cache[1]
    try:
        payload = await _get_json(
            f"{provider.base_url}/models",
            OPENROUTER_TIMEOUT,
            {"Authorization": f"Bearer {provider.api_key}"} if provider.api_key else None,
        )
        fetched = parse_openrouter_catalog(payload)
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        raise UpstreamError("Could not load the OpenRouter model list") from exc
    _openrouter_cache = (time.monotonic() + OPENROUTER_TTL, fetched)
    await _refresh_custom_models(fetched.models)
    return fetched


async def full_openrouter_catalog() -> dict[str, ModelInfo]:
    return (await _openrouter_catalog()).models


async def needs_reasoning_opt_in(model_id: str) -> bool:
    try:
        return model_id in (await _openrouter_catalog()).reasoning_opt_in
    except UpstreamError:
        return False


def merge_custom(custom: list[CustomModel], catalog: OpenRouterCatalog) -> list[ModelInfo]:
    added = [
        ModelInfo(
            id=row.model_id,
            name=known.name if (known := catalog.models.get(row.model_id)) else row.model_id,
            display_name=row.display_name,
            custom=True,
            **{name: getattr(row, name) for name in CAPABILITIES},
        )
        for row in custom
        if row.provider == "openrouter"
    ]
    ids = {m.id for m in added}
    return added + [m for m in catalog.open_weight if m.id not in ids]


def merge_ollama(custom: list[CustomModel], installed: list[ModelInfo]) -> list[ModelInfo]:
    on_disk = {m.id for m in installed}
    added = [
        ModelInfo(
            id=row.model_id,
            name=row.model_id,
            display_name=row.display_name,
            custom=True,
            **{name: getattr(row, name) for name in CAPABILITIES},
        )
        for row in custom
        # one removed with `ollama rm` cannot be chatted with
        if row.provider == "ollama" and row.status == "ready" and row.model_id in on_disk
    ]
    ids = {m.id for m in added}
    return added + [m for m in installed if m.id not in ids]


async def list_openrouter_models() -> list[ModelInfo]:
    if not (await get_provider("openrouter")).api_key:
        raise UpstreamError("No OpenRouter API key configured — add one in Settings")
    fetched = await _openrouter_catalog()
    return merge_custom(await custom_models(), fetched)


async def list_models(provider: Provider) -> list[ModelInfo]:
    if provider.id == "ollama":
        installed = await list_ollama_models()
        return merge_ollama(await custom_models(), installed)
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
    return ModelsResponse(
        default_provider=settings.llm_provider,
        embedding_model=settings.embedding_model,
        providers=providers,
    )


async def resolve(provider_id: str | None, model: str | None) -> tuple[ProviderId, str]:
    provider = await get_provider(provider_id or settings.llm_provider)
    model = model or provider.default_model
    # a saved model works even while the catalog cannot be fetched
    if (
        provider.id == "openrouter"
        and provider.api_key
        and await _custom_model("openrouter", model)
    ):
        return provider.id, model
    try:
        models = await list_models(provider)
    except UpstreamError as exc:
        raise ValidationError(f"Provider {provider.id} is unavailable: {exc.message}") from exc
    if all(m.id != model for m in models):
        raise ValidationError(f"Model {model} is not available from provider {provider.id}")
    return provider.id, model


async def context_window(provider_id: ProviderId, model: str) -> int | None:
    custom = await _custom_model(provider_id, model)
    if provider_id == "ollama":
        return (custom and custom.context_length) or settings.ollama_context_length
    if custom:
        return custom.context_length
    try:
        models = await list_openrouter_models()
    except UpstreamError:
        return None
    return next((m.context_length for m in models if m.id == model), None)


async def supports_tools(provider_id: ProviderId, model: str) -> bool:
    if custom := await _custom_model(provider_id, model):
        return custom.supports_tools
    # every other OpenRouter model offered is tool capable; Ollama ones have to be asked
    if provider_id != "ollama":
        return True
    try:
        return "tools" in (await ollama.show(model)).get("capabilities", ["tools"])
    except AppError:
        return True
