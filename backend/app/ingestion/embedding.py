from functools import lru_cache
from typing import Protocol

from openai import AsyncOpenAI, OpenAIError

from app.core.config import settings
from app.core.exceptions import UpstreamError


class Embedder(Protocol):
    async def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    async def embed_query(self, text: str) -> list[float]: ...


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
        size = settings.embedding_batch_size
        try:
            for start in range(0, len(texts), size):
                response = await self._client.embeddings.create(
                    input=texts[start : start + size], **options
                )
                vectors.extend(item.embedding for item in response.data)
        except OpenAIError as exc:
            raise UpstreamError(f"Embedding request failed: {type(exc).__name__}") from exc
        if wrong := next(
            (len(v) for v in vectors if len(v) != settings.embedding_dimensions), None
        ):
            raise UpstreamError(
                f"{settings.embedding_model} returned {wrong} dimensions, "
                f"EMBEDDING_DIMENSIONS is {settings.embedding_dimensions}"
            )
        return vectors

    async def embed_query(self, text: str) -> list[float]:
        return (await self.embed_documents([text]))[0]


@lru_cache
def get_embedder() -> Embedder:
    return OpenAIEmbedder()
