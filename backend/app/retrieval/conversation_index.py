"""Vectors of chat messages for recall. Qdrant holds no text: read it from Postgres by id."""

from collections.abc import Collection, Sequence
from typing import NamedTuple
from uuid import UUID, uuid5

from qdrant_client import models
from qdrant_client.http.exceptions import ApiException

from app.core.config import settings
from app.core.logging import get_logger
from app.db.models import Message
from app.ingestion.embedding import get_embedder
from app.retrieval.vector_store import get_qdrant_client, upstream_errors

log = get_logger(__name__)

# a chunk must fit the embedder's num_ctx
CHUNK_CHARS = 3000
CHUNK_OVERLAP = 200
# ponytail: text past ~22k chars of one message is not searchable; raise if that bites
MAX_CHUNKS = 8


class Hit(NamedTuple):
    message_id: UUID
    score: float
    chunk: int


def chunk_start(index: int) -> int:
    return index * (CHUNK_CHARS - CHUNK_OVERLAP)


def chunk_text(content: str, index: int) -> str:
    start = chunk_start(index)
    return content[start : start + CHUNK_CHARS]


def _chunk_count(content: str) -> int:
    step = CHUNK_CHARS - CHUNK_OVERLAP
    return min(MAX_CHUNKS, max(1, -(-(len(content) - CHUNK_OVERLAP) // step)))


def _in_conversation(conversation_id: UUID) -> models.FieldCondition:
    return models.FieldCondition(
        key="conversation_id", match=models.MatchValue(value=str(conversation_id))
    )


async def _ensure_collection() -> None:
    client, name = get_qdrant_client(), settings.conversation_index_collection
    if not await client.collection_exists(name):
        try:
            await client.create_collection(
                name,
                vectors_config=models.VectorParams(
                    size=settings.embedding_dimensions,
                    distance=models.Distance.COSINE,
                    on_disk=True,
                ),
                quantization_config=models.ScalarQuantization(
                    scalar=models.ScalarQuantizationConfig(
                        type=models.ScalarType.INT8, always_ram=False
                    )
                ),
            )
        except ApiException:
            if not await client.collection_exists(name):
                raise
    await client.create_payload_index(name, "conversation_id", models.PayloadSchemaType.KEYWORD)


async def index_messages(conversation_id: UUID, messages: Sequence[Message]) -> int:
    """Returns the number of messages indexed; indexing one again overwrites its points."""
    kept = [m for m in messages if len(m.content.strip()) >= settings.recall_min_chars]
    if not kept:
        return 0
    chunks = [(m, i) for m in kept for i in range(_chunk_count(m.content))]
    vectors = await get_embedder().embed_documents([chunk_text(m.content, i) for m, i in chunks])
    points = [
        models.PointStruct(
            id=str(uuid5(m.id, str(i)) if i else m.id),
            vector=vector,
            payload={
                "conversation_id": str(conversation_id),
                "message_id": str(m.id),
                "role": m.role,
                "created_at": m.created_at.isoformat(),
                "chunk": i,
            },
        )
        for (m, i), vector in zip(chunks, vectors, strict=True)
    ]
    with upstream_errors():
        await _ensure_collection()
        await get_qdrant_client().upsert(settings.conversation_index_collection, points)
    return len(kept)


async def search_hits(
    conversation_id: UUID, query: str, limit: int, exclude_ids: Collection[UUID] = ()
) -> list[Hit]:
    """Best chunk of each matching message, best first."""
    client, name = get_qdrant_client(), settings.conversation_index_collection
    with upstream_errors():
        if not await client.collection_exists(name):
            return []
    vector = await get_embedder().embed_query(query)
    excluded = [str(i) for i in exclude_ids]
    must_not = (
        [models.FieldCondition(key="message_id", match=models.MatchAny(any=excluded))]
        if excluded
        else None
    )
    with upstream_errors():
        response = await client.query_points(
            name,
            query=vector,
            query_filter=models.Filter(must=[_in_conversation(conversation_id)], must_not=must_not),
            # enough to still fill `limit` when one long message takes several places
            limit=limit * MAX_CHUNKS,
            score_threshold=settings.recall_score_threshold,
            with_payload=True,
        )
    hits: dict[str, Hit] = {}
    for point in response.points:
        key = point.payload["message_id"]
        hits.setdefault(key, Hit(UUID(key), point.score, point.payload["chunk"]))
    return list(hits.values())[:limit]


async def search(
    conversation_id: UUID,
    query: str,
    limit: int = settings.recall_top_k,
    exclude_ids: Collection[UUID] = (),
) -> list[tuple[UUID, float]]:
    hits = await search_hits(conversation_id, query, limit, exclude_ids)
    return [(hit.message_id, hit.score) for hit in hits]


async def delete_conversation(conversation_id: UUID) -> None:
    """Never raises: a Qdrant outage must not block deleting a conversation."""
    client, name = get_qdrant_client(), settings.conversation_index_collection
    try:
        if await client.collection_exists(name):
            await client.delete(
                name,
                points_selector=models.FilterSelector(
                    filter=models.Filter(must=[_in_conversation(conversation_id)])
                ),
            )
    except Exception:
        log.warning(
            "conversation_index_delete_failed",
            exc_info=True,
            extra={"conversation_id": str(conversation_id)},
        )
