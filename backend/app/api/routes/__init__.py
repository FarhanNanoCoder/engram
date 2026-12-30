from fastapi import APIRouter

from app.api.routes import chat, conversations, documents, health, ingestion, models, search

api_router = APIRouter()
for module in (health, models, documents, ingestion, search, chat, conversations):
    api_router.include_router(module.router)
