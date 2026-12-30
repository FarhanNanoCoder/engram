import re
from difflib import SequenceMatcher
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.providers import ollama
from app.agents.providers.catalog import (
    CAPABILITIES,
    full_openrouter_catalog,
)
from app.agents.providers.catalog import (
    custom_models as saved_models,
)
from app.agents.providers.registry import get_provider
from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    UpstreamError,
    ValidationError,
)
from app.db.models import CustomModel
from app.db.repositories import CustomModelRepository
from app.schemas.models import ModelInfo
from app.schemas.settings import CatalogModelOut

DESCRIPTION_LIMIT = 200
SUGGESTION_CUTOFF = 0.75
# packaging and quantization tags that OpenRouter ids do not carry
NOISE_TOKEN = re.compile(
    r"bf16|fp\d+|int\d+|\d+bit|q\d+(_\w+)?|gguf|ggml|awq|gptq|exl2|bnb|instruct|it"
)


def _trim(text: str | None) -> str:
    text = (text or "").strip()
    if len(text) <= DESCRIPTION_LIMIT:
        return text
    return text[: DESCRIPTION_LIMIT - 1].rstrip() + "…"


async def search_catalog(query: str, limit: int) -> list[CatalogModelOut]:
    query = query.strip().lower()
    tokens = [t for t in re.split(r"[\s/-]+", query) if t]

    def matches(model: ModelInfo) -> bool:
        text = f"{model.id} {model.name}".lower()
        return all(t in text for t in tokens)

    def rank(model: ModelInfo) -> tuple:
        model_id, name = model.id.lower(), model.name.lower()
        return (
            model_id != query,
            not model_id.startswith(query),
            not name.startswith(query),
            not model.free,
            not query and not model.supports_tools,
            name,
        )

    found = sorted(filter(matches, (await full_openrouter_catalog()).values()), key=rank)
    added = {row.model_id for row in await saved_models() if row.provider == "openrouter"}
    return [
        CatalogModelOut(
            **model.model_dump(include={"id", "name", *CAPABILITIES}),
            description=_trim(model.description),
            added=model.id in added,
        )
        for model in found[:limit]
    ]


def _normalize(text: str) -> str:
    tokens = re.split(r"[\s/:-]+", text.lower())
    return " ".join(t for t in tokens if t and not NOISE_TOKEN.fullmatch(t))


def suggest(model_id: str, models: dict[str, ModelInfo]) -> list[str]:
    wanted = _normalize(model_id.split(":")[0])
    wanted_name = _normalize(model_id.split("/")[-1].split(":")[0])

    def score(model: ModelInfo) -> float:
        # names read "Vendor: Model (free)"
        name = model.name.split(": ")[-1].split(" (")[0]
        return max(
            SequenceMatcher(None, wanted, _normalize(model.id.split(":")[0])).ratio(),
            SequenceMatcher(None, wanted_name, _normalize(name)).ratio(),
        )

    scored = [(score(m), m) for m in models.values()]
    close = [(s, m) for s, m in scored if s >= SUGGESTION_CUTOFF]
    close.sort(key=lambda pair: (-pair[0], not pair[1].free, pair[1].id))
    return [m.id for _, m in close[:3]]


async def _openrouter_fields(model_id: str) -> dict:
    if not (await get_provider("openrouter")).api_key:
        raise ValidationError("Add an OpenRouter API key first")
    models = await full_openrouter_catalog()
    info = models.get(model_id) or next(
        (m for key, m in models.items() if key.lower() == model_id.lower()), None
    )
    if info is None:
        message = "Model not found on OpenRouter"
        if close := suggest(model_id, models):
            message += f". Did you mean: {', '.join(close)}?"
        raise ValidationError(message)
    return {"model_id": info.id, **{name: getattr(info, name) for name in CAPABILITIES}}


async def _require_ollama() -> dict[str, dict]:
    try:
        return await ollama.installed_models()
    except UpstreamError as exc:
        raise ValidationError(exc.message) from exc


async def _ollama_fields(model_id: str, download: bool) -> dict:
    installed = model_id in await _require_ollama()
    if not installed and not download:
        raise ConflictError("Model is not installed")
    info = await ollama.inspect(model_id)
    if not info.available:
        raise ValidationError(ollama.UNKNOWN_MODEL)
    if ollama.is_embedding(info):
        raise ValidationError(ollama.EMBEDDING_ONLY)
    fields = {"model_id": model_id, **ollama.columns(info)}
    if not installed:
        fields |= {"status": "pulling", "pull_progress": 0}
    return fields


async def add_custom_model(
    session: AsyncSession,
    model_id: str,
    display_name: str | None,
    provider: str = "openrouter",
    download: bool = False,
) -> CustomModel:
    if provider == "ollama":
        fields = await _ollama_fields(model_id, download)
    else:
        fields = await _openrouter_fields(model_id)
    try:
        model = await CustomModelRepository(session).add(
            provider=provider, display_name=display_name, **fields
        )
    except IntegrityError as exc:
        raise ConflictError(f"Model {fields['model_id']} is already added") from exc
    await session.commit()
    if fields.get("status") == "pulling":
        ollama.start_pull(model.id, model.model_id)
    return model


async def retry_pull(session: AsyncSession, custom_id: UUID) -> CustomModel:
    model = await _existing(CustomModelRepository(session), custom_id)
    if model.provider != "ollama":
        raise ValidationError("Only Ollama models can be downloaded")
    if model.status != "error":
        return model
    await _require_ollama()  # fail now rather than in the background
    model.status, model.pull_progress, model.pull_error = "pulling", 0, None
    await session.commit()
    ollama.start_pull(model.id, model.model_id)
    return model


async def _existing(repository: CustomModelRepository, custom_id: UUID) -> CustomModel:
    if model := await repository.get(custom_id):
        return model
    raise NotFoundError("Custom model not found")


async def rename_custom_model(
    session: AsyncSession, custom_id: UUID, display_name: str | None
) -> CustomModel:
    model = await _existing(CustomModelRepository(session), custom_id)
    model.display_name = display_name
    await session.commit()
    return model


async def delete_custom_model(session: AsyncSession, custom_id: UUID) -> None:
    repository = CustomModelRepository(session)
    await repository.delete(await _existing(repository, custom_id))
    await session.commit()
    ollama.cancel_pull(custom_id)
