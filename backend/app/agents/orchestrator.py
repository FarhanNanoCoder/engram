from collections.abc import Awaitable, Callable
from functools import lru_cache
from time import perf_counter
from uuid import UUID

from langchain_core.messages import HumanMessage, SystemMessage
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.agent_loop import AgentLoop
from app.agents.budget import input_budget
from app.agents.citations import strip_dangling_citations
from app.agents.context_usage import summarize
from app.agents.events import TurnRecorder
from app.agents.llm import create_llm
from app.agents.memory import History, build_history, load_history
from app.agents.memory_update import schedule_memory_update
from app.agents.prompts import NO_THINK_SWITCH, SCOPE_NOTE, SYSTEM_PROMPT
from app.agents.providers.catalog import context_window, resolve, supports_tools
from app.agents.think import strip_think
from app.agents.titles import schedule_title
from app.agents.tool_markup import strip_tool_markup
from app.agents.tools.base import ToolContext
from app.agents.tools.factory import build_registry
from app.agents.tools.mcp_tool import load_mcp_tools
from app.core.config import ProviderId, settings
from app.core.exceptions import NotFoundError, ValidationError
from app.core.logging import get_logger
from app.core.text import strip_nul
from app.db.models import Artifact, Conversation
from app.db.repositories import (
    ArtifactRepository,
    ConversationRepository,
    MessageRepository,
    ToolExecutionRepository,
)
from app.retrieval.context import location_of
from app.retrieval.service import get_retrieval_service
from app.retrieval.vector_store import get_vector_store
from app.schemas.chat import (
    ChatMetadata,
    ChatRequest,
    ChatResponse,
    ContextBreakdown,
    ContextUsage,
    Source,
)

log = get_logger(__name__)
TITLE_LENGTH = 60
SNIPPET_LENGTH = 300
STOPPED_ANSWER = "_(stopped)_"
LISTED_ARTIFACTS = 20


def _system_prompt(request: ChatRequest, provider: ProviderId) -> str:
    parts = [SYSTEM_PROMPT]
    scope = [
        f"{label} {value}"
        for label, value in (
            ("repository_id", request.repository_id),
            ("document_id", request.document_id),
        )
        if value
    ]
    if scope:
        parts.append(SCOPE_NOTE.format(scope=" and ".join(scope)))
    if provider == "ollama" and not settings.ollama_think:
        parts.append(NO_THINK_SWITCH)
    return "\n".join(parts)


def _add_artifact_list(history: History, artifacts: list[Artifact]) -> None:
    """Stable context, so it sits right after the thread memory."""
    if not artifacts:
        return
    lines = [f"- {a.id} · {a.title} · {a.type} · v{a.current_version}" for a in artifacts]
    block = "\n".join(["Artifacts in this chat:", *lines])
    at = 1 if history.memory_version is not None else 0
    history.messages.insert(at, SystemMessage(block, additional_kwargs={"section": "artifacts"}))


def _sources(ctx: ToolContext) -> list[Source]:
    return [
        Source(
            index=index,
            document_id=r.document_id,
            document=r.document_name,
            location=location_of(r),
            start_line=r.start_line,
            end_line=r.end_line,
            relevance_score=r.score,
            snippet=r.content[:SNIPPET_LENGTH],
        )
        for index, r in enumerate(ctx.sources.values(), start=1)
    ]


class ChatOrchestrator:
    def __init__(self, loop_for: Callable[[ProviderId, str], Awaitable[AgentLoop]]) -> None:
        self._loop_for = loop_for

    async def chat(
        self,
        session: AsyncSession,
        request: ChatRequest,
        user_id: str | None = None,
        turn: TurnRecorder | None = None,
    ) -> ChatResponse:
        """One agent turn. A live recorder (streaming) also gets the conversation up front
        and saves what it has when the turn is stopped."""
        turn = turn or TurnRecorder()
        created = False
        started = perf_counter()
        # these open their own short sessions, so run them before this one takes a connection
        provider, model = await resolve(request.provider, request.model)
        window = await context_window(provider, model)
        use_tools = await supports_tools(provider, model)
        loop = await self._loop_for(provider, model)
        budget = input_budget(window)
        if request.retry_message_id:
            question, history = await self._retry_history(session, request, budget)
            request = request.model_copy(update={"message": question})
        else:
            history = await self._history(session, request, budget)
        if not use_tools:
            # such a model cannot open or change them
            history.messages = [
                m for m in history.messages if m.additional_kwargs.get("section") != "artifacts"
            ]
        messages = [
            SystemMessage(_system_prompt(request, provider)),
            *history.messages,
            HumanMessage(request.message),
        ]
        ctx = ToolContext(repository_id=request.repository_id, document_id=request.document_id)

        async def save(stopped: bool = False) -> ChatResponse | None:
            result = turn.result
            if stopped:
                partial = strip_nul(strip_tool_markup(strip_think(turn.answer)))
                # a retry stopped before any text keeps the original answer
                if not partial and request.retry_message_id:
                    return None
                result.answer = partial or STOPPED_ANSWER
            usage = summarize(
                result.breakdown or ContextBreakdown(),
                result.answer,
                context_window=window,
                history_included=history.included - result.history_dropped,
                history_total=history.total,
                memory_window=settings.memory_window_messages,
                retrieved_chunks=len(ctx.sources),
                memory_version=history.memory_version,
                recalled_messages=history.recalled,
            )
            conversation = await self._conversation(session, request, user_id)
            return await self._persist(
                session,
                conversation,
                request,
                ctx,
                turn,
                usage,
                (perf_counter() - started) * 1000,
                provider,
                model,
                stopped,
            )

        # up front: tools store artifacts under it while the model runs
        if request.conversation_id is None:
            conversation = await self._conversation(session, request, user_id)
            await session.commit()
            request = request.model_copy(update={"conversation_id": conversation.id})
            created = True
        turn.emit(
            "start",
            {
                "conversation_id": str(request.conversation_id),
                "provider": provider,
                "model": model,
                "created": created,
                "retry_message_id": str(request.retry_message_id)
                if request.retry_message_id
                else None,
            },
        )
        try:
            ctx.conversation_id = request.conversation_id
            # no session is open while the model and tools run
            await loop.run(messages, ctx, window, turn, use_tools)
            # past this point a disconnect must not interrupt the write
            turn.committing = True
            return await save()
        except BaseException:
            if turn.stopped and not turn.committing:
                turn.close_open_items()
                await session.rollback()
                await save(stopped=True)
            elif created:
                await self._discard_empty(session, request.conversation_id)
            raise

    async def _discard_empty(self, session: AsyncSession, conversation_id: UUID) -> None:
        await session.rollback()
        conversations = ConversationRepository(session)
        conversation = await conversations.get(conversation_id, lock=True)
        if conversation and not await MessageRepository(session).count(conversation_id):
            await conversations.delete(conversation)
        await session.commit()

    async def _history(self, session: AsyncSession, request: ChatRequest, budget: int) -> History:
        conversation_id = request.conversation_id
        if conversation_id is None:
            return History()
        if await ConversationRepository(session).get(conversation_id) is None:
            raise NotFoundError("Conversation not found")
        rows, memory = await load_history(session, conversation_id)
        artifacts = await ArtifactRepository(session).list_recent(conversation_id, LISTED_ARTIFACTS)
        # releases the connection, and forgets loaded rows so they are read again afterwards
        await session.close()
        history = await build_history(conversation_id, request.message, rows, memory, budget)
        _add_artifact_list(history, artifacts)
        return history

    async def _retry_history(
        self, session: AsyncSession, request: ChatRequest, budget: int
    ) -> tuple[str, History]:
        """The question behind the answer being retried, and the history before it."""
        conversation_id = request.conversation_id
        if await ConversationRepository(session).get(conversation_id) is None:
            raise NotFoundError("Conversation not found")
        rows, memory = await load_history(session, conversation_id)
        at = next((i for i, m in enumerate(rows) if m.id == request.retry_message_id), None)
        if at is None:
            raise NotFoundError("Message not found")
        if rows[at].role != "assistant":
            raise ValidationError("Only assistant messages can be retried")
        asked = next((i for i in reversed(range(at)) if rows[i].role == "user"), None)
        if asked is None:
            raise ValidationError("No user message precedes this answer")
        question = rows[asked].content
        artifacts = await ArtifactRepository(session).list_recent(conversation_id, LISTED_ARTIFACTS)
        await session.close()
        history = await build_history(
            conversation_id, question, rows[:asked], memory, budget, later=rows[asked:]
        )
        _add_artifact_list(history, artifacts)
        return question, history

    async def _conversation(
        self, session: AsyncSession, request: ChatRequest, user_id: str | None
    ) -> Conversation:
        conversations = ConversationRepository(session)
        if request.conversation_id is None:
            return await conversations.create(title=request.message[:TITLE_LENGTH], user_id=user_id)
        # locked so it cannot be deleted while the reply is written
        conversation = await conversations.get(request.conversation_id, lock=True)
        if conversation is None:
            raise NotFoundError("Conversation was deleted while the answer was being generated")
        return conversation

    async def _persist(
        self,
        session: AsyncSession,
        conversation: Conversation,
        request: ChatRequest,
        ctx: ToolContext,
        turn: TurnRecorder,
        usage: ContextUsage,
        latency_ms: float,
        provider: ProviderId,
        model: str,
        stopped: bool,
    ) -> ChatResponse:
        result = turn.result
        sources = _sources(ctx)
        answer = strip_dangling_citations(result.answer, len(sources))
        executions = [run.info for run in result.tool_runs]
        metadata = ChatMetadata(
            provider=provider,
            model=model,
            retrieval_count=len(sources),
            tool_calls=[e.tool for e in executions],
            latency_ms=round(latency_ms),
            llm_latency_ms=round(result.llm_ms),
            retrieval_latency_ms=round(ctx.retrieval_ms),
            prompt_tokens=ctx.usage.prompt_tokens,
            completion_tokens=ctx.usage.completion_tokens,
            iterations=result.iterations,
            context=usage,
        )
        messages = MessageRepository(session)
        meta = {
            "sources": [s.model_dump(mode="json") for s in sources],
            "tool_executions": [e.model_dump(mode="json") for e in executions],
            "metadata": metadata.model_dump(mode="json"),
            "trace": [item.model_dump(mode="json") for item in turn.trace],
            "stopped": stopped,
            "artifacts": [a.model_dump(mode="json") for a in ctx.artifacts],
        }
        if request.retry_message_id:
            reply = await messages.get(request.retry_message_id)
            if reply is None:
                raise NotFoundError("Message was deleted while the answer was being generated")
            reply.content, reply.meta = answer, meta
            await ToolExecutionRepository(session).delete_for_message(reply.id)
        else:
            await messages.add(conversation.id, "user", request.message)
            reply = await messages.add(conversation.id, "assistant", answer, meta=meta)
        if ctx.artifacts:
            await ArtifactRepository(session).link_message(
                reply.id, [(a.artifact_id, a.version) for a in ctx.artifacts]
            )
        for run in result.tool_runs:
            await ToolExecutionRepository(session).add(
                conversation.id,
                run.info.tool,
                run.info.input,
                run.info.status,
                run.info.duration_ms,
                output_summary=run.summary,
                error=run.info.error,
                message_id=reply.id,
            )
        placeholder = request.message[:TITLE_LENGTH] if request.message else ""
        # a title chosen by the user (POST /conversations) is kept
        needs_title = (
            not request.retry_message_id
            and usage.history_messages_total == 0
            and conversation.title in (None, "", placeholder)
        )
        await ConversationRepository(session).touch(
            conversation, title=None if conversation.title else placeholder
        )
        response = ChatResponse(
            conversation_id=conversation.id,
            message_id=reply.id,
            answer=answer,
            sources=sources,
            tool_executions=executions,
            metadata=metadata,
            trace=turn.trace,
            stopped=stopped,
        )
        await session.commit()
        if needs_title and not stopped:
            schedule_title(conversation.id, request.message, answer, placeholder)
        if not stopped:
            schedule_memory_update(conversation.id, input_budget(usage.context_window))
        log.info("chat_completed", extra=metadata.model_dump(exclude={"model"}))
        return response


@lru_cache
def get_chat_orchestrator() -> ChatOrchestrator:
    retrieval, store = get_retrieval_service(), get_vector_store()

    async def loop_for(provider: ProviderId, model: str) -> AgentLoop:
        llm = await create_llm(provider, model)
        return AgentLoop(llm, build_registry(llm, retrieval, store, await load_mcp_tools()))

    return ChatOrchestrator(loop_for)
