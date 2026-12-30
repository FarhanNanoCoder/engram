from types import SimpleNamespace

import pytest

from app.agents import memory
from app.agents.citations import strip_dangling_citations


@pytest.mark.parametrize(
    "answer,count,clean",
    [
        ("Tokens expire [1].", 0, "Tokens expire."),
        ("A [1] B [3].", 1, "A [1] B."),
        ("Both [1, 4].", 2, "Both [1]."),
        ("Use `a[0]` or:\n```\nb[7]\n```\n[2]", 0, "Use `a[0]` or:\n```\nb[7]\n```\n"),
        ("See [1](http://x).", 0, "See [1](http://x)."),
    ],
)
def test_strip_dangling_citations(answer, count, clean):
    assert strip_dangling_citations(answer, count) == clean


@pytest.mark.parametrize(
    "answer,sources,expected",
    [
        ("Read items[0] first.", 0, "Read items[0] first."),
        ("Read arr[1][2] then f(x)[3].", 0, "Read arr[1][2] then f(x)[3]."),
        ("see [3].", 2, "see."),
        ("see [3].", 3, "see [3]."),
        ("Both [1, 9].", 1, "Both [1]."),
        ("Both [1][9].", 1, "Both [1]."),
        ("[2] first", 0, " first"),
    ],
)
def test_only_citation_shaped_markers_are_stripped(answer, sources, expected):
    assert strip_dangling_citations(answer, sources) == expected


async def test_history_drops_old_citation_numbers(monkeypatch):
    class Messages:
        def __init__(self, _):
            pass

        async def list_for_conversation(self, conversation_id, limit):
            return [
                SimpleNamespace(role="user", content="what is [1]?"),
                SimpleNamespace(role="assistant", content="Tokens expire [1], see items[0]."),
            ]

    monkeypatch.setattr(memory, "MessageRepository", Messages)
    history = await memory.load_history(None, None)
    assert [m.content for m in history] == ["what is [1]?", "Tokens expire, see items[0]."]


@pytest.mark.parametrize(
    "answer",
    [
        "~~~\nb[7] = [3]\n~~~",
        "Code:\n\n    x = [3]\n    y = [4]\n",
        "Use ``a ` [3]`` here.",
        "````\n```\n[3]\n```\n````",
        "```\nunclosed [3]",
    ],
)
def test_every_kind_of_code_is_left_alone(answer):
    assert strip_dangling_citations(answer, 0) == answer


def test_prose_around_code_is_still_cleaned():
    assert strip_dangling_citations("a [3]\n~~~\n[3]\n~~~\nb [3]", 0) == "a\n~~~\n[3]\n~~~\nb"
