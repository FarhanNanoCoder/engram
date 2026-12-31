import json

from langchain_core.messages import (
    AIMessage,
    BaseMessage,
    HumanMessage,
    SystemMessage,
    ToolMessage,
)

from app.core.tokens import count_tokens
from app.schemas.chat import ContextBreakdown, ContextUsage


def measure(messages: list[BaseMessage], tools: list[dict] | None = None) -> ContextBreakdown:
    """Token estimate of one LLM call's input; the last human message is the current question."""
    current = next((m for m in reversed(messages) if isinstance(m, HumanMessage)), None)
    breakdown = ContextBreakdown(tool_definitions=count_tokens(json.dumps(tools)) if tools else 0)
    for message in messages:
        text = message.text
        if section := message.additional_kwargs.get("section"):  # "memory" | "recalled"
            setattr(breakdown, section, getattr(breakdown, section) + count_tokens(text))
        elif isinstance(message, SystemMessage):
            breakdown.system += count_tokens(text)
        elif isinstance(message, ToolMessage):
            breakdown.tool_results += count_tokens(text)
        elif message is current:
            breakdown.user_message += count_tokens(text)
        elif isinstance(message, AIMessage) and (calls := _calls(message)):
            breakdown.tool_calls += count_tokens(text) + sum(map(count_tokens, calls))
        else:
            breakdown.history += count_tokens(text)
    return breakdown


def _calls(message: AIMessage) -> list[str]:
    return [
        f"{call['name']} {json.dumps(call['args'])}"
        for call in [*message.tool_calls, *message.invalid_tool_calls]
    ]


def largest(current: ContextBreakdown | None, candidate: ContextBreakdown) -> ContextBreakdown:
    return candidate if current is None or candidate.total > current.total else current


def summarize(
    breakdown: ContextBreakdown,
    answer: str,
    *,
    context_window: int | None,
    history_included: int,
    history_total: int,
    memory_window: int,
    retrieved_chunks: int,
    memory_version: int | None = None,
    recalled_messages: int = 0,
) -> ContextUsage:
    breakdown = breakdown.model_copy(update={"completion": count_tokens(answer)})
    return ContextUsage(
        context_window=context_window,
        used_tokens=breakdown.total,
        breakdown=breakdown,
        history_messages_included=history_included,
        history_messages_total=history_total,
        memory_window=memory_window,
        retrieved_chunks=retrieved_chunks,
        memory_version=memory_version,
        recalled_messages=recalled_messages,
    )
