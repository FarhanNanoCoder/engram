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

from app.agents.budget import fit, input_budget
from app.agents.context_usage import largest, measure
from app.agents.events import TurnRecorder
from app.agents.prompts import (
    DUPLICATE_SEARCH,
    FINAL_ANSWER_PROMPT,
    LAST_TOOL_PROMPT,
    NO_TOOLS_PROMPT,
    SEARCH_RESULTS_PROMPT,
)
from app.agents.results import AgentResult, ToolRun
from app.agents.think import ThinkSplitter, strip_think
from app.agents.tool_markup import parse_tool_calls, strip_tool_markup
from app.agents.tools.base import ToolContext, ToolOutcome
from app.agents.tools.registry import ToolRegistry
from app.core.config import settings
from app.core.exceptions import AppError, UpstreamError
from app.core.logging import get_logger
from app.core.observability import timer
from app.core.text import strip_nul
from app.retrieval.context import location_of
from app.schemas.chat import ToolExecutionInfo

log = get_logger(__name__)
SHOWN_CONTENT = 500


def _inline_results(messages: list[BaseMessage]) -> list[BaseMessage]:
    """Fold the forced search into the question: models without tools reject tool messages."""
    results = "\n\n".join(m.text for m in messages if isinstance(m, ToolMessage))
    inlined = [m for m in messages if not isinstance(m, ToolMessage)]
    at = max(i for i, m in enumerate(inlined) if isinstance(m, HumanMessage))
    question = inlined[at].text
    inlined[at] = HumanMessage(SEARCH_RESULTS_PROMPT.format(question=question, results=results))
    return inlined


def _clean(text: str) -> str:
    """The reply as an answer; empty when nothing but thinking or tool markup is left."""
    text = strip_tool_markup(strip_nul(strip_think(text)))
    return text if any(c.isalnum() for c in text) else ""


def _shown_args(name: str, args: dict) -> dict:
    """Artifact content is stored as a version; the trace only needs its start."""
    content = args.get("content")
    if name.endswith("_artifact") and isinstance(content, str) and len(content) > SHOWN_CONTENT:
        return {**args, "content": f"{content[:SHOWN_CONTENT]}... [{len(content)} characters]"}
    return args


def _search_key(name: str, args: dict, ctx: ToolContext) -> tuple | None:
    if not name.startswith("search_") or not isinstance(query := args.get("query"), str):
        return None
    scoped = {**args, **ctx.scope, "query": " ".join(query.lower().split())}
    return name, *sorted((k, str(v)) for k, v in scoped.items() if v is not None)


def _fallback_answer(ctx: ToolContext) -> str:
    """Used when the model will not write an answer: show what was found."""
    ranked = sorted(enumerate(ctx.sources.values(), start=1), key=lambda s: -s[1].score)
    if not ranked:
        return "I couldn't finish composing an answer. Please try again or rephrase the question."
    lines = ["I couldn't finish composing an answer. Here's what I found:", ""]
    for index, source in ranked[:5]:
        # inline code keeps brackets and markup in the snippet literal
        first = next((line.strip() for line in source.content.splitlines() if line.strip()), "")
        snippet = first.replace("`", "'")[:120]
        lines.append(f"- `{location_of(source)}` [{index}]" + (f": `{snippet}`" if snippet else ""))
    return "\n".join(lines)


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
        budget = input_budget(context_window)
        if not use_tools:
            search = {
                "name": "search_documentation",
                "args": {"query": messages[-1].text[:2000]},
                "id": "forced_search",
            }
            messages.append(await self._run_tool(search, ctx, turn))
            return await self._answer(messages, budget, ctx, turn, inline=True)
        tools = self._registry.definitions()
        model = self._llm.bind_tools(tools)
        while result.iterations < settings.agent_max_iterations:
            if result.iterations == settings.agent_max_iterations - 1:
                messages.append(SystemMessage(LAST_TOOL_PROMPT))
            reply = await self._call(model, messages, budget, ctx, turn, tools)
            if not reply.tool_calls and not reply.invalid_tool_calls:
                if calls := parse_tool_calls(strip_think(reply.text), tools):
                    turn.answer_reset()
                    reply = reply.model_copy(update={"tool_calls": calls})
                elif answer := _clean(reply.text):
                    result.answer = answer
                    return result
                else:
                    turn.answer_reset()
                    break
            # thinking is never sent back to the model
            content = strip_tool_markup(strip_think(reply.text))
            messages.append(reply.model_copy(update={"content": content}))
            for call in reply.tool_calls:
                messages.append(await self._run_tool(call, ctx, turn))
            # every tool call the model made needs a reply, including unparseable ones
            messages.extend(
                ToolMessage("Error: arguments were not valid JSON", tool_call_id=call["id"])
                for call in reply.invalid_tool_calls
            )

        messages.append(SystemMessage(FINAL_ANSWER_PROMPT))
        return await self._answer(messages, budget, ctx, turn)

    async def _answer(
        self,
        messages: list[BaseMessage],
        budget: int,
        ctx: ToolContext,
        turn: TurnRecorder,
        inline: bool = False,
    ) -> AgentResult:
        """A final answer without tools: one retry, then a summary of the sources."""
        for retry in (False, True):
            if retry:
                messages.append(SystemMessage(NO_TOOLS_PROMPT))
            reply = await self._call(self._llm, messages, budget, ctx, turn, inline=inline)
            if answer := _clean(reply.text):
                turn.result.answer = answer
                return turn.result
            turn.answer_reset()
        log.warning("llm_no_final_answer")
        turn.result.answer = _fallback_answer(ctx)
        return turn.result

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
        shown = _shown_args(name, args)
        turn.tool_start(call["id"], name, shown)
        key = _search_key(name, args, ctx)
        with timer() as elapsed:
            try:
                if key and key in ctx.searched:
                    outcome = ToolOutcome(DUPLICATE_SEARCH, "duplicate query")
                else:
                    outcome = await self._registry.execute(name, args, ctx)
                    if key and not outcome.error:
                        ctx.searched.add(key)
                error = outcome.error
            except asyncio.CancelledError:
                info = ToolExecutionInfo(
                    tool=name, status="failed", duration_ms=0, input=shown, error="Stopped"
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
            tool=name, status=status, duration_ms=duration_ms, input=shown, error=error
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
        if outcome and outcome.artifact:
            ctx.artifacts.append(outcome.artifact)
            turn.emit("artifact", outcome.artifact.model_dump(mode="json"))
        content = outcome.content_for_llm if outcome else f"Error: {error}"
        return ToolMessage(content, tool_call_id=call["id"])
