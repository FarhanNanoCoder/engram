from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage

from app.agents.budget import TRUNCATED, fit
from app.agents.context_usage import measure


def words(count):
    return " ".join(["w"] * count)


def conversation(result):
    call = {"name": "t", "args": {}, "id": "1"}
    return [
        SystemMessage("system"),
        HumanMessage(words(50)),
        AIMessage(words(40)),
        HumanMessage("question"),
        AIMessage("", tool_calls=[call]),
        ToolMessage(result, tool_call_id="1"),
    ]


def test_input_within_budget_is_untouched():
    messages = conversation("short")
    assert fit(messages, None, 1000) == (messages, 0)


def test_oldest_history_goes_first():
    messages = conversation(words(10))
    fitted, dropped = fit(messages, None, 60)
    assert dropped == 1 and fitted == [messages[0], *messages[2:]]
    assert len(messages) == 6


def test_tool_results_are_truncated_but_stay_delimited():
    messages = conversation(f"<tool_output>\n{words(500)}\n</tool_output>")
    fitted, dropped = fit(messages, None, 60)
    result = fitted[-1].content
    assert dropped == 2
    assert result.endswith(TRUNCATED + "\n</tool_output>")
    assert measure(fitted).total <= 60
    assert [m.content for m in fitted[:2]] == ["system", "question"]
