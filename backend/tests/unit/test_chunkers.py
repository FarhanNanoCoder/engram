from itertools import pairwise

import pytest

from app.core.config import settings
from app.ingestion.chunkers.registry import chunk_document
from app.ingestion.parsers.registry import parse


@pytest.fixture(autouse=True)
def small_chunks(monkeypatch):
    monkeypatch.setattr(settings, "chunk_size_tokens", 20)
    monkeypatch.setattr(settings, "chunk_overlap_tokens", 5)


def chunks_of(path: str, text: str):
    chunks = chunk_document(parse(path, text.encode()), path)
    lines = text.split("\n")
    for chunk in chunks:
        assert chunk.content in "\n".join(lines[chunk.start_line - 1 : chunk.end_line])
    assert [c.sequence for c in chunks] == list(range(len(chunks)))
    return chunks


def test_text_chunks_overlap():
    chunks = chunks_of("a.txt", "\n".join(f"line {i} alpha beta" for i in range(30)))
    assert len(chunks) > 1
    assert all(b.start_line <= a.end_line for a, b in pairwise(chunks))


def test_markdown_splits_on_headers_outside_code_fences():
    text = (
        "---\nx: 1\n---\n# Title\n\n## One\nbody one\n\n```\n# not a header\n```\n## Two\nbody two"
    )
    chunks = chunks_of("a.md", text)
    assert [(c.start_line, c.chunk_type) for c in chunks] == [(4, "section"), (12, "section")]
    assert "# not a header" in chunks[0].content


def test_code_chunks_keep_definitions():
    source = "\n\n".join(
        f"def f{i}(a, b):\n    total = a + b + {i}\n    return total * total + {i}"
        for i in range(4)
    )
    chunks = chunks_of("a.py", source)
    assert [c.chunk_type for c in chunks] == ["function"] * 4
    assert [c.start_line for c in chunks] == [1, 5, 9, 13]
