from typing import Annotated

from fastapi import Depends, Header
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.orchestrator import ChatOrchestrator, get_chat_orchestrator
from app.db.session import get_session
from app.ingestion.service import IngestionService, get_ingestion_service
from app.retrieval.service import RetrievalService, get_retrieval_service

SessionDep = Annotated[AsyncSession, Depends(get_session)]
IngestionDep = Annotated[IngestionService, Depends(get_ingestion_service)]
RetrievalDep = Annotated[RetrievalService, Depends(get_retrieval_service)]
OrchestratorDep = Annotated[ChatOrchestrator, Depends(get_chat_orchestrator)]
UserIdDep = Annotated[str | None, Header(alias="X-User-Id", max_length=255)]
