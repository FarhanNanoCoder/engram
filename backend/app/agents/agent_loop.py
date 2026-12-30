import asyncio

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import (
    AIMessage,
    BaseMessage,
    HumanMessage,
    SystemMessage,
    ToolMessage,
    message_chunk_to_message,
)
from langchain_core.messages.ai import add_ai_message_chunks

from app.agents.budget import fit
from app.agents.context_usage import largest, measure
from app.agents.events import TurnRecorder
from app.agents.prompts import FINAL_ANSWER_PROMPT, SEARCH_RESULTS_PROMPT
from app.agents.results import AgentResult, ToolRun
from app.agents.think import ThinkSplitter, strip_think
from app.agents.tools.base import ToolContext
from app.agents.tools.registry import ToolRegistry
from app.core.config import settings
from app.core.exceptions import AppError, UpstreamError
from app.core.logging import get_logger
from app.core.observability import timer
from app.core.text import strip_nul
from app.schemas.chat import ToolExecutionInfo

log = get_logger(__name__)


def _inline_results(messages: list[BaseMessage]) -> list[BaseMessage]:
    """Fold the forced search into the question: models without tools reject tool messages."""
    results = "\n\n".join(m.text for m in messages if isinstance(m, ToolMessage))
    *rest, question = [m for m in messages if not isinstance(m, ToolMessage)]
    return [
        *rest,
        HumanMessage(SEARCH_RESULTS_PROMPT.format(question=question.text, results=results)),
    ]


class AgentLoop:
    def __init__(self, llm: BaseChatModel, registry: ToolRegistry) -> None:
        self._llm = llm
        self._registry = registry

    async def run(
        self,
        messages: list[BaseMessage],
        ctx: ToolContext,
        context_window: int | None = None,
        turn: TurnRecorder | None = None,
        use_tools: bool = True,
    ) -> AgentResult:
        turn = turn or TurnRecorder()
        # kept on the recorder so a stopped turn can still be saved
        result = turn.result
        window = context_window or settings.context_default_tokens
        budget = max(window - settings.completion_reserve_tokens, window // 2)
        if not use_tools:
            search = {
                "name": "search_documentation",
                "args": {"query": messages[-1].text[:2000]},
                "id": "forced_search",
            }
            messages.append(await self._run_tool(search, ctx, turn))
            reply = await self._call(self._llm, messages, budget, ctx, turn, inline=True)
            return self._finish(result, reply)
        tools = self._registry.definitions()
        model = self._llm.bind_tools(tools)
        while result.iterations < settings.agent_max_iterations:
            reply = await self._call(model, messages, budget, ctx, turn, tools)
            if not reply.tool_calls and not reply.invalid_tool_calls:
                return self._finish(result, reply)
            # thinking is never sent back to the model
            messages.append(reply.model_copy(update={"content": strip_think(reply.text)}))
            for call in reply.tool_calls:
                messages.append(await self._run_tool(call, ctx, turn))
            # every tool call the model made needs a reply, including unparseable ones
            messages.extend(
                ToolMessage("Error: arguments were not valid JSON", tool_call_id=call["id"])
                for call in reply.invalid_tool_calls
            )

        messages.append(SystemMessage(FINAL_ANSWER_PROMPT))
        reply = await self._call(self._llm, messages, budget, ctx, turn)
        return self._finish(result, reply)

    def _finish(self, result: AgentResult, reply: AIMessage) -> AgentResult:
        result.answer = strip_nul(strip_think(reply.text))
        if not result.answer:
            raise UpstreamError("LLM returned an empty answer")
        return result

    async def _call(
        self,
        model,
        messages,
        budget: int,
        ctx: ToolContext,
        turn: TurnRecorder,
        tools: list[dict] | None = None,
        inline: bool = False,
    ) -> AIMessage:
        result = turn.result
        messages, dropped = fit(messages, tools, budget)
        result.history_dropped = max(result.history_dropped, dropped)
        result.breakdown = largest(result.breakdown, measure(messages, tools))
        if inline:
            messages = _inline_results(messages)
        try:
            with timer() as elapsed:
                reply = await self._stream(model, messages, turn)
        except Exception as exc:
            log.exception("llm_request_failed")
            raise UpstreamError("LLM request failed") from exc
        result.llm_ms += elapsed.ms
        result.iterations += 1
        ctx.usage.add(reply)
        if reply.tool_calls or reply.invalid_tool_calls:
            turn.answer_reset()
        return reply

    async def _stream(self, model, messages, turn: TurnRecorder) -> AIMessage:
        turn.begin_call()
        splitter, chunks = ThinkSplitter(), []
        async for chunk in model.astream(messages):
            chunks.append(chunk)
            if reasoning := chunk.additional_kwargs.get("reasoning_content"):
                turn.thinking(reasoning)
            turn.feed(splitter.feed(chunk.text))
        turn.feed(splitter.flush())
        return message_chunk_to_message(add_ai_message_chunks(chunks[0], *chunks[1:]))

    async def _run_tool(self, call: dict, ctx: ToolContext, turn: TurnRecorder) -> ToolMessage:
        name, args = strip_nul(call["name"]), strip_nul(call["args"])
        outcome, error = None, None
        turn.tool_start(call["id"], name, args)
        with timer() as elapsed:
            try:
                outcome = await self._registry.execute(name, args, ctx)
                error = outcome.error
            except asyncio.CancelledError:
                info = ToolExecutionInfo(
                    tool=name, status="failed", duration_ms=0, input=args, error="Stopped"
                )
                turn.result.tool_runs.append(ToolRun(info, None))
                raise
            except AppError as exc:
                error = exc.message
            except Exception:
                log.exception("tool_crashed", extra={"tool": name})
                error = "Tool execution failed"
        error = strip_nul(error)
        status = "failed" if error else "completed"
        duration_ms = round(elapsed.ms)
        log.info(
            "tool_execution",
            extra={"tool": name, "status": status, "duration_ms": duration_ms, "error": error},
        )
        info = ToolExecutionInfo(
            tool=name, status=status, duration_ms=duration_ms, input=args, error=error
        )
        summary = strip_nul(outcome.summary) if outcome else None
        turn.result.tool_runs.append(ToolRun(info, summary))
        label = strip_nul(outcome.label) if outcome else None
        turn.tool_end(
            call["id"],
            status,
            duration_ms,
            error,
            label or (summary[:80] if summary else None),
            len(outcome.sources) if outcome else 0,
        )
        content = outcome.content_for_llm if outcome else f"Error: {error}"
        return ToolMessage(content, tool_call_id=call["id"])
