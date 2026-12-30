from functools import lru_cache
from typing import Protocol

import httpx
from openai import AsyncOpenAI, OpenAIError

from app.core.config import settings
from app.core.exceptions import UpstreamError


class Embedder(Protocol):
    async def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    async def embed_query(self, text: str) -> list[float]: ...


def _check_dimensions(vectors: list[list[float]]) -> list[list[float]]:
    if wrong := next((len(v) for v in vectors if len(v) != settings.embedding_dimensions), None):
        raise UpstreamError(
            f"{settings.embedding_model} returned {wrong} dimensions, "
            f"EMBEDDING_DIMENSIONS is {settings.embedding_dimensions}"
        )
    return vectors


def _batches(texts: list[str]):
    size = settings.embedding_batch_size
    for start in range(0, len(texts), size):
        yield texts[start : start + size]


class OllamaEmbedder:
    """Native /api/embed: unlike /v1 it honours num_ctx and keep_alive, which keeps memory low."""

    def __init__(self) -> None:
        self._url = settings.embedding_base_url.rstrip("/").removesuffix("/v1") + "/api/embed"

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        try:
            async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
                for batch in _batches(texts):
                    response = await client.post(
                        self._url,
                        json={
                            "model": settings.embedding_model,
                            "input": batch,
                            "truncate": True,
                            "keep_alive": settings.ollama_keep_alive,
                            "options": {"num_ctx": settings.embedding_num_ctx},
                        },
                    )
                    response.raise_for_status()
                    vectors.extend(response.json()["embeddings"])
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise UpstreamError(f"Embedding request failed: {type(exc).__name__}") from exc
        return _check_dimensions(vectors)

    async def embed_query(self, text: str) -> list[float]:
        return (await self.embed_documents([text]))[0]


class OpenAIEmbedder:
    def __init__(self) -> None:
        self._client = AsyncOpenAI(
            api_key=settings.embedding_api_key.get_secret_value(),
            base_url=settings.embedding_base_url,
            timeout=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
        )

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        options = {"model": settings.embedding_model}
        # other providers and older models reject the dimensions parameter
        if settings.embedding_model.startswith("text-embedding-3"):
            options["dimensions"] = settings.embedding_dimensions
        vectors: list[list[float]] = []
        try:
            for batch in _batches(texts):
                response = await self._client.embeddings.create(input=batch, **options)
                vectors.extend(item.embedding for item in response.data)
        except OpenAIError as exc:
            raise UpstreamError(f"Embedding request failed: {type(exc).__name__}") from exc
        return _check_dimensions(vectors)

    async def embed_query(self, text: str) -> list[float]:
        return (await self.embed_documents([text]))[0]


@lru_cache
def get_embedder() -> Embedder:
    return OllamaEmbedder() if settings.embedding_provider == "ollama" else OpenAIEmbedder()
