from fastapi import APIRouter

from app.api.routes import (
    chat,
    conversations,
    documents,
    health,
    ingestion,
    mcp,
    models,
    search,
    settings,
)

api_router = APIRouter()
for module in (health, models, documents, ingestion, search, chat, conversations, settings, mcp):
    api_router.include_router(module.router)
