from pathlib import PurePosixPath

from app.db.models.enums import SourceType
from app.ingestion.parsers.base import ParsedDocument
from app.ingestion.parsers.markdown import parse_markdown
from app.ingestion.parsers.pdf import parse_pdf
from app.ingestion.parsers.text import parse_text

PARSERS = {
    ".pdf": (parse_pdf, SourceType.PDF),
    ".md": (parse_markdown, SourceType.MARKDOWN),
    ".markdown": (parse_markdown, SourceType.MARKDOWN),
    ".txt": (parse_text, SourceType.TEXT),
}
CODE_PARSER = (parse_text, SourceType.CODE)


def extension_of(path: str) -> str:
    return PurePosixPath(path).suffix.lower()


def source_type_for(path: str) -> SourceType:
    return PARSERS.get(extension_of(path), CODE_PARSER)[1]


def parse(path: str, content: bytes) -> ParsedDocument:
    return PARSERS.get(extension_of(path), CODE_PARSER)[0](content)
