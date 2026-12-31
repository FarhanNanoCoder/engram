from uuid import UUID

from fastapi import APIRouter, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import SessionDep, UserIdDep
from app.core.exceptions import ConflictError, NotFoundError
from app.db.models import Conversation, ConversationMemory
from app.db.repositories import (
    ConversationMemoryRepository,
    ConversationRepository,
    MessageRepository,
    ToolExecutionRepository,
)
from app.retrieval import conversation_index
from app.schemas.conversations import (
    ConversationCreate,
    ConversationDetail,
    ConversationOut,
    MemoryFact,
    MemoryOut,
    MemoryUpdate,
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
    await conversation_index.delete_conversation(conversation_id)


def _memory_out(memory: ConversationMemory) -> MemoryOut:
    # stored text is not held to the PUT limits
    return MemoryOut.model_construct(
        summary=memory.summary,
        facts=[
            MemoryFact.model_construct(
                text=fact["text"],
                source_message_id=UUID(source) if (source := fact["source_message_id"]) else None,
            )
            for fact in memory.facts
        ],
        decisions=memory.decisions,
        open=memory.open_items,
        covers_until_message_id=memory.covers_until_message_id,
        version=memory.version,
        model=memory.model,
        edited_by_user=memory.edited_by_user,
        updated_at=memory.updated_at,
    )


@router.get("/{conversation_id}/memory", response_model=MemoryOut)
async def get_memory(conversation_id: UUID, session: SessionDep):
    memory = await ConversationMemoryRepository(session).get(conversation_id)
    if memory is None:
        raise NotFoundError("This conversation has no memory yet")
    return _memory_out(memory)


@router.put("/{conversation_id}/memory", response_model=MemoryOut)
async def save_memory(conversation_id: UUID, body: MemoryUpdate, session: SessionDep):
    # same lock as the background update, so the two cannot overwrite each other
    if await ConversationRepository(session).get(conversation_id, lock=True) is None:
        raise NotFoundError("Conversation not found")
    repository = ConversationMemoryRepository(session)
    memory = await repository.get(conversation_id)
    if body.version is not None and body.version != (memory.version if memory else 0):
        raise ConflictError("Memory changed while you were editing — reload")
    memory = memory or await repository.create(conversation_id)
    memory.summary = body.summary
    memory.facts = [fact.model_dump(mode="json") for fact in body.facts]
    memory.decisions, memory.open_items = body.decisions, body.open
    memory.version += 1
    memory.edited_by_user = True
    await session.commit()
    return _memory_out(memory)
