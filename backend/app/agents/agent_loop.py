from dataclasses import dataclass, field

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, SystemMessage, ToolMessage

from app.agents.budget import fit
from app.agents.context_usage import largest, measure
from app.agents.prompts import FINAL_ANSWER_PROMPT
from app.agents.think import strip_think
from app.agents.tools.base import ToolContext
from app.agents.tools.registry import ToolRegistry
from app.core.config import settings
from app.core.exceptions import AppError, UpstreamError
from app.core.logging import get_logger
from app.core.observability import timer
from app.core.text import strip_nul
from app.schemas.chat import ContextBreakdown, ToolExecutionInfo

log = get_logger(__name__)


@dataclass
class ToolRun:
    info: ToolExecutionInfo
    summary: str | None


@dataclass
class AgentResult:
    answer: str = ""
    iterations: int = 0
    llm_ms: float = 0.0
    tool_runs: list[ToolRun] = field(default_factory=list)
    # input of the largest LLM call
    breakdown: ContextBreakdown | None = None
    # most history messages any call had to drop to fit the budget
    history_dropped: int = 0


class AgentLoop:
    def __init__(self, llm: BaseChatModel, registry: ToolRegistry) -> None:
        self._llm = llm
        self._registry = registry

    async def run(
        self, messages: list[BaseMessage], ctx: ToolContext, context_window: int | None = None
    ) -> AgentResult:
        result = AgentResult()
        window = context_window or settings.context_default_tokens
        budget = max(window - settings.completion_reserve_tokens, window // 2)
        tools = self._registry.definitions()
        model = self._llm.bind_tools(tools)
        while result.iterations < settings.agent_max_iterations:
            reply = await self._call(model, messages, budget, ctx, result, tools)
            if not reply.tool_calls and not reply.invalid_tool_calls:
                return self._finish(result, reply)
            messages.append(reply)
            for call in reply.tool_calls:
                messages.append(await self._run_tool(call, ctx, result))
            # every tool call the model made needs a reply, including unparseable ones
            messages.extend(
                ToolMessage("Error: arguments were not valid JSON", tool_call_id=call["id"])
                for call in reply.invalid_tool_calls
            )

        messages.append(SystemMessage(FINAL_ANSWER_PROMPT))
        return self._finish(result, await self._call(self._llm, messages, budget, ctx, result))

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
        result: AgentResult,
        tools: list[dict] | None = None,
    ) -> AIMessage:
        messages, dropped = fit(messages, tools, budget)
        result.history_dropped = max(result.history_dropped, dropped)
        result.breakdown = largest(result.breakdown, measure(messages, tools))
        try:
            with timer() as elapsed:
                reply = await model.ainvoke(messages)
        except Exception as exc:
            log.exception("llm_request_failed")
            raise UpstreamError("LLM request failed") from exc
        result.llm_ms += elapsed.ms
        result.iterations += 1
        ctx.usage.add(reply)
        return reply

    async def _run_tool(self, call: dict, ctx: ToolContext, result: AgentResult) -> ToolMessage:
        name, args = strip_nul(call["name"]), strip_nul(call["args"])
        outcome, error = None, None
        with timer() as elapsed:
            try:
                outcome = await self._registry.execute(name, args, ctx)
                error = outcome.error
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
        result.tool_runs.append(ToolRun(info, strip_nul(outcome.summary) if outcome else None))
        content = outcome.content_for_llm if outcome else f"Error: {error}"
        return ToolMessage(content, tool_call_id=call["id"])
