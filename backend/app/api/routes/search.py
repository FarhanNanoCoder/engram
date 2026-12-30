import time

from fastapi import APIRouter

from app.api.dependencies import RetrievalDep
from app.retrieval.service import SearchFilters
from app.schemas.search import SearchRequest, SearchResponse

router = APIRouter(tags=["search"])


@router.post("/search", response_model=SearchResponse)
async def search(body: SearchRequest, retrieval: RetrievalDep) -> SearchResponse:
    filters = SearchFilters(
        document_id=body.document_id,
        repository_id=body.repository_id,
        source_type=body.source_type,
        chunk_type=body.chunk_type,
    )
    started = time.perf_counter()
    results = await retrieval.search(body.query, body.top_k, body.score_threshold, filters)
    latency_ms = int((time.perf_counter() - started) * 1000)
    return SearchResponse(results=results, count=len(results), latency_ms=latency_ms)
