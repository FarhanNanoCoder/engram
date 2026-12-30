from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage

from app.agents.context_usage import largest, measure, summarize
from app.core.tokens import count_tokens
from app.schemas.chat import ContextBreakdown


def test_measure_classifies_messages():
    call = {"name": "search_documentation", "args": {"query": "auth"}, "id": "1"}
    breakdown = measure(
        [
            SystemMessage("system prompt"),
            HumanMessage("earlier question"),
            AIMessage("earlier answer"),
            HumanMessage("current question"),
            AIMessage("", tool_calls=[call]),
            ToolMessage("retrieved chunk", tool_call_id="1"),
            SystemMessage("answer now"),
        ]
    )

    assert breakdown == ContextBreakdown(
        system=count_tokens("system prompt") + count_tokens("answer now"),
        history=count_tokens("earlier question") + count_tokens("earlier answer"),
        user_message=count_tokens("current question"),
        tool_calls=count_tokens('search_documentation {"query": "auth"}'),
        tool_results=count_tokens("retrieved chunk"),
    )


def test_largest_call_is_kept():
    small, big = ContextBreakdown(system=1), ContextBreakdown(system=1, tool_results=5)

    assert largest(None, small) is small
    assert largest(small, big) is big
    assert largest(big, small) is big


def test_summarize_adds_completion():
    usage = summarize(
        ContextBreakdown(system=3),
        "final answer",
        context_window=None,
        history_included=2,
        history_total=4,
        memory_window=2,
        retrieved_chunks=0,
    )

    assert usage.breakdown.completion == count_tokens("final answer")
    assert usage.used_tokens == 3 + usage.breakdown.completion
