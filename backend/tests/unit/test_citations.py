import pytest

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
