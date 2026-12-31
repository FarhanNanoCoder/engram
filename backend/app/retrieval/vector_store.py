from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol
from uuid import UUID

from qdrant_client import AsyncQdrantClient, models
from qdrant_client.http.exceptions import ApiException

from app.core.config import settings
from app.core.exceptions import UpstreamError
from app.core.logging import get_logger
from app.db.models.enums import SourceType

log = get_logger(__name__)
INDEXED_FIELDS = (
    "document_id",
    "repository_id",
    "source_type",
    "content_kind",
    "chunk_type",
    "embedding_model",
)
BATCH_SIZE = 128


@dataclass
class VectorPoint:
    id: str
    vector: list[float]
    payload: dict


@dataclass
class VectorHit:
    payload: dict
    score: float


class VectorStore(Protocol):
    async def ensure_collection(self, strict: bool = False) -> None: ...

    async def upsert(self, points: list[VectorPoint]) -> None: ...

    async def delete_document(self, document_id: UUID, keep: set[str] | None = None) -> None: ...

    async def search(
        self,
        vector: list[float],
        limit: int,
        filters: dict[str, str] | None = None,
        score_threshold: float | None = None,
    ) -> list[VectorHit]: ...

    async def list_document_chunks(self, document_id: UUID) -> list[dict]: ...

    async def health(self) -> bool: ...


@contextmanager
def upstream_errors() -> Iterator[None]:
    try:
        yield
    except ApiException as exc:
        raise UpstreamError("Vector store request failed") from exc


def _match(key: str, value: str) -> models.FieldCondition:
    return models.FieldCondition(key=key, match=models.MatchValue(value=value))


def _condition(key: str, value: str) -> models.FieldCondition | models.Filter:
    # repository chunks have source_type "github"; content_kind says which of them are code
    if key == "source_type" and value == SourceType.CODE:
        return models.Filter(should=[_match(key, value), _match("content_kind", value)])
    return _match(key, value)


def _filter(filters: dict[str, str] | None) -> models.Filter | None:
    conditions = [_condition(key, value) for key, value in (filters or {}).items()]
    return models.Filter(must=conditions) if conditions else None


@lru_cache
def get_qdrant_client() -> AsyncQdrantClient:
    api_key = settings.qdrant_api_key
    return AsyncQdrantClient(
        url=settings.qdrant_url,
        api_key=(api_key.get_secret_value() or None) if api_key else None,
    )


class QdrantVectorStore:
    def __init__(self, client: AsyncQdrantClient | None = None) -> None:
        self._client = client or get_qdrant_client()
        self._collection = settings.qdrant_collection

    async def ensure_collection(self, strict: bool = False) -> None:
        with upstream_errors():
            if await self._client.collection_exists(self._collection):
                await self._check_dimensions(strict)
            else:
                await self._create_collection()
            for field in INDEXED_FIELDS:
                await self._client.create_payload_index(
                    self._collection, field, models.PayloadSchemaType.KEYWORD
                )
            if not strict:
                await self._warn_other_models()

    async def _warn_other_models(self) -> None:
        current = _match("embedding_model", settings.embedding_model)
        others = await self._client.count(
            self._collection, count_filter=models.Filter(must_not=[current])
        )
        if others.count:
            log.warning(
                "embedding_model_changed: re-index to search these points again",
                extra={"points": others.count, "embedding_model": settings.embedding_model},
            )

    async def _create_collection(self) -> None:
        try:
            await self._client.create_collection(
                self._collection,
                vectors_config=models.VectorParams(
                    size=settings.embedding_dimensions, distance=models.Distance.COSINE
                ),
            )
        except ApiException:
            # api and worker start together; the other one may have created it
            if not await self._client.collection_exists(self._collection):
                raise

    async def _check_dimensions(self, strict: bool) -> None:
        info = await self._client.get_collection(self._collection)
        size = info.config.params.vectors.size
        if size == settings.embedding_dimensions:
            return
        if not (await self._client.count(self._collection)).count:
            await self._client.delete_collection(self._collection)
            await self._create_collection()
            return
        message = (
            f"Qdrant collection {self._collection} holds {size}-dimension vectors but "
            f"EMBEDDING_DIMENSIONS is {settings.embedding_dimensions}; "
            "re-create the collection and re-index"
        )
        log.error(message)
        if strict:
            raise UpstreamError(message)

    async def upsert(self, points: list[VectorPoint]) -> None:
        with upstream_errors():
            for start in range(0, len(points), BATCH_SIZE):
                await self._client.upsert(
                    self._collection,
                    [
                        models.PointStruct(id=p.id, vector=p.vector, payload=p.payload)
                        for p in points[start : start + BATCH_SIZE]
                    ],
                )

    async def delete_document(self, document_id: UUID, keep: set[str] | None = None) -> None:
        selector = _filter({"document_id": str(document_id)})
        if keep:
            selector.must_not = [models.HasIdCondition(has_id=list(keep))]
        with upstream_errors():
            await self._client.delete(
                self._collection, points_selector=models.FilterSelector(filter=selector)
            )

    async def search(
        self,
        vector: list[float],
        limit: int,
        filters: dict[str, str] | None = None,
        score_threshold: float | None = None,
    ) -> list[VectorHit]:
        # vectors from another model are not comparable with the query vector
        filters = {**(filters or {}), "embedding_model": settings.embedding_model}
        with upstream_errors():
            response = await self._client.query_points(
                self._collection,
                query=vector,
                query_filter=_filter(filters),
                limit=limit,
                score_threshold=score_threshold,
                with_payload=True,
            )
        return [VectorHit(point.payload, point.score) for point in response.points]

    async def list_document_chunks(self, document_id: UUID) -> list[dict]:
        payloads, offset = [], None
        with upstream_errors():
            while True:
                records, offset = await self._client.scroll(
                    self._collection,
                    scroll_filter=_filter({"document_id": str(document_id)}),
                    limit=BATCH_SIZE,
                    offset=offset,
                )
                payloads.extend(record.payload for record in records)
                if offset is None:
                    return sorted(payloads, key=lambda p: p["sequence"])

    async def health(self) -> bool:
        try:
            await self._client.get_collections()
        except Exception:
            return False
        return True


@lru_cache
def get_vector_store() -> VectorStore:
    return QdrantVectorStore()
