from fastapi import APIRouter

from app.api.dependencies import OrchestratorDep, SessionDep, UserIdDep
from app.schemas.chat import ChatRequest, ChatResponse

router = APIRouter(tags=["chat"])


@router.post("/chat", response_model=ChatResponse)
async def chat(
    body: ChatRequest,
    session: SessionDep,
    orchestrator: OrchestratorDep,
    user_id: UserIdDep = None,
) -> ChatResponse:
    return await orchestrator.chat(session, body, user_id)
