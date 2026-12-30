from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.ingestion.chunkers.base import split_with_lines, splitter_options


def chunk_text(text: str, path: str) -> list[tuple[str, str, int, int]]:
    splitter = RecursiveCharacterTextSplitter(**splitter_options())
    return [("text", *piece) for piece in split_with_lines(splitter, text)]
