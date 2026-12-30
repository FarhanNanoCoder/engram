from uuid import UUID

from fastapi import APIRouter, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import SessionDep, UserIdDep
from app.core.exceptions import NotFoundError
from app.db.models import Conversation
from app.db.repositories import (
    ConversationRepository,
    MessageRepository,
    ToolExecutionRepository,
)
from app.schemas.conversations import (
    ConversationCreate,
    ConversationDetail,
    ConversationOut,
    MessageOut,
    ToolExecutionOut,
)

router = APIRouter(prefix="/conversations", tags=["conversations"])


async def _get_or_404(session: AsyncSession, conversation_id: UUID) -> Conversation:
    conversation = await ConversationRepository(session).get(conversation_id)
    if conversation is None:
        raise NotFoundError("Conversation not found")
    return conversation


@router.get("", response_model=list[ConversationOut])
async def list_conversations(session: SessionDep, user_id: UserIdDep = None):
    return await ConversationRepository(session).list(user_id)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ConversationOut)
async def create_conversation(
    body: ConversationCreate, session: SessionDep, user_id: UserIdDep = None
):
    conversation = await ConversationRepository(session).create(body.title, user_id)
    await session.commit()
    return conversation


@router.get("/{conversation_id}", response_model=ConversationDetail)
async def get_conversation(conversation_id: UUID, session: SessionDep) -> ConversationDetail:
    conversation = await _get_or_404(session, conversation_id)
    messages = await MessageRepository(session).list_for_conversation(conversation_id)
    executions = await ToolExecutionRepository(session).list_for_conversation(conversation_id)
    return ConversationDetail(
        **ConversationOut.model_validate(conversation).model_dump(),
        messages=[MessageOut.model_validate(message) for message in messages],
        tool_executions=[ToolExecutionOut.model_validate(item) for item in executions],
    )


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(conversation_id: UUID, session: SessionDep) -> None:
    conversation = await _get_or_404(session, conversation_id)
    await ConversationRepository(session).delete(conversation)
    await session.commit()
