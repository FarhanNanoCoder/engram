from app.ingestion.embedding import Embedder
from app.retrieval.vector_store import VectorStore
from app.schemas.search import SearchResult

MAX_OVERLAP_RATIO = 0.5


def _is_redundant(candidate: SearchResult, kept: SearchResult) -> bool:
    if (candidate.document_id, candidate.file_path) != (kept.document_id, kept.file_path):
        return False
    shared = min(candidate.end_line, kept.end_line) - max(candidate.start_line, kept.start_line) + 1
    shorter = min(candidate.end_line - candidate.start_line, kept.end_line - kept.start_line) + 1
    # neighbouring chunks share a few lines by design; only drop mostly-duplicated ones
    return shared / shorter > MAX_OVERLAP_RATIO


def deduplicate(results: list[SearchResult]) -> list[SearchResult]:
    kept: list[SearchResult] = []
    for result in results:
        if not any(_is_redundant(result, other) for other in kept):
            kept.append(result)
    return kept


class Retriever:
    def __init__(self, embedder: Embedder, store: VectorStore) -> None:
        self._embedder = embedder
        self._store = store

    async def retrieve(
        self, query: str, top_k: int, score_threshold: float, filters: dict[str, str]
    ) -> list[SearchResult]:
        vector = await self._embedder.embed_query(query)
        hits = await self._store.search(vector, top_k * 2, filters, score_threshold)
        results = [SearchResult(**hit.payload, score=hit.score) for hit in hits]
        return deduplicate(results)[:top_k]
