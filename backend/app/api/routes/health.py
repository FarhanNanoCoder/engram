from fastapi import APIRouter
from sqlalchemy import text

from app.api.dependencies import RetrievalDep, SessionDep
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
    return HealthResponse(
        status="ok" if database_ok and qdrant_ok else "degraded",
        database="ok" if database_ok else "error",
        qdrant="ok" if qdrant_ok else "error",
    )
