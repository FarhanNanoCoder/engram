import re

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage, ToolMessage

from app.agents.context_usage import measure
from app.core.config import settings
from app.core.tokens import count_tokens

TRUNCATED = "\n[truncated to fit the context window]"
# keep the closing tag, it marks where untrusted data ends
CLOSING_TAG = re.compile(r"\n</(?:source|tool_output)>\Z")


def input_budget(context_window: int | None) -> int:
    window = context_window or settings.context_default_tokens
    return max(window - settings.completion_reserve_tokens, window // 2)


def _truncate(text: str, max_tokens: int) -> str:
    closing = match.group() if (match := CLOSING_TAG.search(text)) else ""
    max_tokens -= count_tokens(TRUNCATED + closing)
    length = len(text)
    while length and (size := count_tokens(text[:length])) > max(max_tokens, 0):
        length = min(length - 1, length * max(max_tokens, 0) // size)
    return text[:length] + TRUNCATED + closing


def fit(
    messages: list[BaseMessage], tools: list[dict] | None, budget: int
) -> tuple[list[BaseMessage], int]:
    """Trim a copy of one call's input to the budget; returns it and the history dropped.

    Oldest history goes first, then the largest tool results. The system prompt and the
    current question are never touched.
    """
    fitted = list(messages)
    excess = measure(fitted, tools).total - budget
    current = next((m for m in reversed(fitted) if isinstance(m, HumanMessage)), None)
    dropped = 0
    while excess > 0 and current is not None:
        end = next(i for i, m in enumerate(fitted) if m is current)
        oldest = next((i for i in range(end) if not isinstance(fitted[i], SystemMessage)), None)
        if oldest is None:
            break
        excess -= count_tokens(fitted.pop(oldest).text)
        dropped += 1

    results = [i for i, m in enumerate(fitted) if isinstance(m, ToolMessage)]
    for i in sorted(results, key=lambda i: -count_tokens(fitted[i].text)):
        if excess <= 0:
            break
        size = count_tokens(fitted[i].text)
        content = _truncate(fitted[i].text, size - excess)
        if (saved := size - count_tokens(content)) > 0:
            fitted[i] = fitted[i].model_copy(update={"content": content})
            excess -= saved
    return fitted, dropped
