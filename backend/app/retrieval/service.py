from functools import lru_cache
from uuid import UUID

from pydantic import BaseModel

from app.core.config import settings
from app.core.logging import get_logger
from app.core.observability import timer
from app.ingestion.embedding import get_embedder
from app.retrieval.retriever import Retriever
from app.retrieval.vector_store import VectorStore, get_vector_store
from app.schemas.search import SearchResult

log = get_logger(__name__)


class SearchFilters(BaseModel):
    document_id: UUID | None = None
    repository_id: UUID | None = None
    source_type: str | None = None
    chunk_type: str | None = None


class RetrievalService:
    def __init__(self, retriever: Retriever, store: VectorStore) -> None:
        self._retriever = retriever
        self._store = store

    async def search(
        self,
        query: str,
        top_k: int | None = None,
        score_threshold: float | None = None,
        filters: SearchFilters | None = None,
    ) -> list[SearchResult]:
        with timer() as elapsed:
            results = await self._retriever.retrieve(
                query,
                top_k or settings.retrieval_top_k,
                settings.retrieval_score_threshold if score_threshold is None else score_threshold,
                filters.model_dump(mode="json", exclude_none=True) if filters else {},
            )
        log.info("retrieval", extra={"results": len(results), "latency_ms": elapsed.ms})
        return results

    async def health(self) -> bool:
        return await self._store.health()


@lru_cache
def get_retrieval_service() -> RetrievalService:
    store = get_vector_store()
    return RetrievalService(Retriever(get_embedder(), store), store)
