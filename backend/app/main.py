from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from app.api.middleware import BodyLimit, OriginGuard, request_context
from app.api.routes import api_router
from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.retrieval.vector_store import get_vector_store

log = get_logger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_logging()
    try:
        await get_vector_store().ensure_collection()
    except Exception:
        log.warning("qdrant_collection_unavailable", exc_info=True)
    yield


app = FastAPI(title="Engram", lifespan=lifespan)
# the last one added runs first
app.add_middleware(BodyLimit)
app.add_middleware(OriginGuard)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "X-Response-Time-ms"],
)
app.middleware("http")(request_context)
register_exception_handlers(app)
app.include_router(api_router, prefix=settings.api_prefix)
