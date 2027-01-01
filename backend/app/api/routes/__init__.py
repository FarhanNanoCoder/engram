from fastapi import APIRouter

from app.api.routes import (
    artifacts,
    chat,
    conversations,
    custom_models,
    documents,
    health,
    ingestion,
    mcp,
    models,
    search,
    settings,
)

api_router = APIRouter()
for module in (
    health,
    models,
    documents,
    ingestion,
    search,
    chat,
    conversations,
    artifacts,
    settings,
    custom_models,
    mcp,
):
    api_router.include_router(module.router)
api_router.include_router(settings.background_router)
