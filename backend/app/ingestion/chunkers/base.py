from dataclasses import dataclass

from langchain_text_splitters import TextSplitter

from app.core.config import settings
from app.core.tokens import count_tokens


@dataclass
class Chunk:
    content: str
    sequence: int
    chunk_type: str
    start_line: int
    end_line: int
    file_path: str


def splitter_options() -> dict:
    return {
        "chunk_size": settings.chunk_size_tokens,
        "chunk_overlap": settings.chunk_overlap_tokens,
        "length_function": count_tokens,
    }


def split_with_lines(splitter: TextSplitter, text: str) -> list[tuple[str, int, int]]:
    """Return (content, start_line, end_line) for each piece, lines 1-based within text."""
    pieces = []
    position = -1
    for content in splitter.split_text(text):
        found = text.find(content, position + 1)
        position = found if found >= 0 else max(text.find(content), 0)
        start = text.count("\n", 0, position) + 1
        pieces.append((content, start, start + content.count("\n")))
    return pieces
