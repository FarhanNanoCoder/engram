"""Ollama's native API and public library: model details, device fit and background pulls."""

import asyncio
import json
from collections.abc import AsyncIterator
from uuid import UUID

import httpx

from app.agents.providers.registry import ollama_url
from app.core.config import settings
from app.core.exceptions import AppError, UpstreamError, ValidationError
from app.core.logging import get_logger
from app.db.repositories import CustomModelRepository
from app.db.session import SessionLocal
from app.schemas.settings import OllamaModelInfo

log = get_logger(__name__)
TIMEOUT = 10.0
# Ollama can stay silent for a while between layers and while verifying
PULL_TIMEOUT = httpx.Timeout(TIMEOUT, read=600)
REGISTRY = "https://registry.ollama.ai/v2"
MANIFEST_TYPE = "application/vnd.docker.distribution.manifest.v2+json"
NOT_RUNNING = "Ollama is not running"
UNKNOWN_MODEL = "Model not found in the Ollama library"
EMBEDDING_ONLY = "This is an embedding model"
INTERRUPTED = "Download interrupted — retry"

# the references keep running tasks alive
_pulls: dict[UUID, asyncio.Task] = {}


async def _request(method: str, path: str, **kwargs) -> dict:
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.request(method, ollama_url(path), **kwargs)
            response.raise_for_status()
            return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise UpstreamError(NOT_RUNNING) from exc


async def installed_models() -> dict[str, dict]:
    return {m["name"]: m for m in (await _request("GET", "/api/tags"))["models"]}


async def show(name: str) -> dict:
    return await _request("POST", "/api/show", json={"model": name})


async def _library(name: str) -> tuple[int, dict] | None:
    """Download size and config of a model that is not installed; None when unknown."""
    repository, tag = name.rsplit(":", 1)
    if "/" not in repository:
        repository = f"library/{repository}"
    url = f"{REGISTRY}/{repository}"
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
            response = await client.get(f"{url}/manifests/{tag}", headers={"Accept": MANIFEST_TYPE})
            if response.status_code == 404:
                return None
            response.raise_for_status()
            manifest = response.json()
            blob = await client.get(f"{url}/blobs/{manifest['config']['digest']}")
            blob.raise_for_status()
            size = sum(
                layer["size"]
                for layer in manifest["layers"]
                if layer["mediaType"].endswith(".model")
            )
            return size, blob.json()
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        raise UpstreamError("Could not reach the Ollama library") from exc


def device_fit(size_bytes: int | None) -> tuple[str, str]:
    memory = settings.host_memory_gb
    if not size_bytes:
        return "unknown", "The size of this model is unknown."
    # weights plus runtime and context
    needed = size_bytes * 1.2 / 1024**3
    if memory <= 0:
        return "unknown", f"Needs about {needed:.1f} GB; this device's memory is unknown."
    fit = "good" if needed <= memory * 0.6 else "tight" if needed <= memory * 0.85 else "too_large"
    return fit, f"Needs about {needed:.1f} GB of your {memory:g} GB memory."


def is_embedding(info: OllamaModelInfo) -> bool:
    return info.capabilities is not None and "completion" not in info.capabilities


async def inspect(name: str) -> OllamaModelInfo:
    """`name` is `[namespace/]model:tag`. Never downloads the model."""
    available, size, context_length, capabilities, details = True, None, None, None, {}
    try:
        installed = (await installed_models()).get(name)
    except UpstreamError:
        installed = None
    if installed:
        payload = await show(name)
        size, details = installed.get("size"), payload.get("details") or {}
        capabilities = payload.get("capabilities") or []
        info = payload.get("model_info") or {}
        length = info.get(f"{info.get('general.architecture')}.context_length")
        limit = settings.ollama_context_length
        context_length = min(length, limit) if length else limit
    elif found := await _library(name):
        size, config = found
        details = {
            "parameter_size": config.get("model_type"),
            "quantization_level": config.get("file_type"),
            "family": config.get("model_family"),
        }
        # the library has no capability list; embedding models show in the family or name
        if "bert" in (details["family"] or "") or "embed" in name:
            capabilities = ["embedding"]
    else:
        available = False
    fit, fit_reason = device_fit(size)
    return OllamaModelInfo(
        name=name,
        installed=bool(installed),
        available=available,
        size_bytes=size,
        parameters=details.get("parameter_size"),
        quantization=details.get("quantization_level"),
        family=details.get("family"),
        context_length=context_length,
        capabilities=capabilities,
        fit=fit,
        fit_reason=fit_reason,
        host_memory_gb=settings.host_memory_gb if settings.host_memory_gb > 0 else None,
    )


def columns(info: OllamaModelInfo) -> dict:
    """The custom_models columns that describe an Ollama model."""
    capabilities = info.capabilities or []
    return {
        "context_length": info.context_length,
        "supports_tools": "tools" in capabilities,
        "supports_reasoning": "thinking" in capabilities,
        "free": True,
        "size_bytes": info.size_bytes,
        "parameters": info.parameters,
        "quantization": info.quantization,
    }


async def parse_pull(lines: AsyncIterator[str]) -> AsyncIterator[int]:
    """Overall percentage from the NDJSON stream of /api/pull; 100 only on success."""
    layers: dict[str, tuple[int, int]] = {}
    best = 0
    async for line in lines:
        if not line.strip():
            continue
        event = json.loads(line)
        if error := event.get("error"):
            raise UpstreamError(UNKNOWN_MODEL if "file does not exist" in error else error)
        if event.get("status") == "success":
            yield 100
            return
        if digest := event.get("digest"):
            layers[digest] = (event.get("completed", 0), event.get("total", 0))
        total = sum(total for _, total in layers.values())
        done = sum(done for done, _ in layers.values())
        if total and (percent := min(99, done * 100 // total)) > best:
            best = percent
            yield percent
    raise UpstreamError(INTERRUPTED)


async def _update(custom_id: UUID, **fields) -> None:
    async with SessionLocal() as session:
        if row := await CustomModelRepository(session).get(custom_id):
            for key, value in fields.items():
                setattr(row, key, value)
            await session.commit()


async def _pull(custom_id: UUID, name: str) -> None:
    try:
        async with (
            httpx.AsyncClient(timeout=PULL_TIMEOUT) as client,
            client.stream("POST", ollama_url("/api/pull"), json={"model": name}) as response,
        ):
            response.raise_for_status()
            async for percent in parse_pull(response.aiter_lines()):
                if percent < 100:
                    await _update(custom_id, pull_progress=percent)
        info = await inspect(name)
        if is_embedding(info):
            raise ValidationError(EMBEDDING_ONLY)
        await _update(custom_id, status="ready", pull_progress=100, **columns(info))
    except Exception as exc:
        log.warning("ollama_pull_failed", exc_info=True)
        message = exc.message if isinstance(exc, AppError) else "Download failed — retry"
        await _update(custom_id, status="error", pull_error=message)


def start_pull(custom_id: UUID, name: str) -> None:
    task = asyncio.create_task(_pull(custom_id, name))
    _pulls[custom_id] = task
    task.add_done_callback(lambda _: _pulls.pop(custom_id, None))


def cancel_pull(custom_id: UUID) -> None:
    if task := _pulls.get(custom_id):
        task.cancel()


async def fail_interrupted_pulls() -> None:
    """A restart kills the pull tasks, so no row can still be pulling."""
    async with SessionLocal() as session:
        for row in await CustomModelRepository(session).list():
            if row.status == "pulling":
                row.status, row.pull_error = "error", INTERRUPTED
        await session.commit()
