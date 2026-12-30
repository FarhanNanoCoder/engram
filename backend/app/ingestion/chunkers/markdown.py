import re

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.ingestion.chunkers.base import split_with_lines, splitter_options

HEADER = re.compile(r"#{1,6}\s")
FENCE = re.compile(r"\s*(```|~~~)")


def _sections(text: str) -> list[tuple[int, str]]:
    """Split at headers outside code fences; a header with no body stays with what follows."""
    sections: list[tuple[int, list[str]]] = [(1, [])]
    in_fence = has_body = False
    for number, line in enumerate(text.split("\n"), start=1):
        if FENCE.match(line):
            in_fence = not in_fence
        is_header = not in_fence and bool(HEADER.match(line))
        if is_header and has_body:
            sections.append((number, []))
            has_body = False
        sections[-1][1].append(line)
        has_body = has_body or (not is_header and bool(line.strip()))
    return [(start, "\n".join(lines)) for start, lines in sections]


def chunk_markdown(text: str, path: str) -> list[tuple[str, str, int, int]]:
    splitter = RecursiveCharacterTextSplitter(**splitter_options())
    return [
        ("section", content, start + offset - 1, end + offset - 1)
        for offset, section in _sections(text)
        for content, start, end in split_with_lines(splitter, section)
    ]
