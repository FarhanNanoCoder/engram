from app.db.models.enums import SourceType
from app.ingestion.chunkers.base import Chunk
from app.ingestion.chunkers.code import chunk_code
from app.ingestion.chunkers.markdown import chunk_markdown
from app.ingestion.chunkers.text import chunk_text
from app.ingestion.parsers.base import ParsedDocument
from app.ingestion.parsers.registry import source_type_for

CHUNKERS = {SourceType.MARKDOWN: chunk_markdown, SourceType.CODE: chunk_code}


def chunk_document(document: ParsedDocument, path: str) -> list[Chunk]:
    chunker = CHUNKERS.get(source_type_for(path), chunk_text)
    chunks: list[Chunk] = []
    for section in document.sections:
        for chunk_type, content, start, end in chunker(section.text, path):
            offset = section.start_line - 1
            chunks.append(
                Chunk(content, len(chunks), chunk_type, start + offset, end + offset, path)
            )
    return chunks
