from fastapi import APIRouter
from sqlalchemy import text

from app.agents.providers.catalog import list_ollama_models
from app.api.dependencies import RetrievalDep, SessionDep
from app.core.exceptions import UpstreamError
from app.core.logging import get_logger
from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])
log = get_logger(__name__)


@router.get("/health", response_model=HealthResponse)
async def health(session: SessionDep, retrieval: RetrievalDep) -> HealthResponse:
    try:
        await session.execute(text("SELECT 1"))
        database_ok = True
    except Exception:
        log.warning("database_health_failed", exc_info=True)
        database_ok = False
    try:
        qdrant_ok = await retrieval.health()
    except Exception:
        log.warning("qdrant_health_failed", exc_info=True)
        qdrant_ok = False
    try:
        await list_ollama_models()
        ollama_ok = True
    except UpstreamError:
        ollama_ok = False
    return HealthResponse(
        status="ok" if database_ok and qdrant_ok and ollama_ok else "degraded",
        database="ok" if database_ok else "error",
        qdrant="ok" if qdrant_ok else "error",
        ollama="ok" if ollama_ok else "error",
    )
