from dataclasses import dataclass

from app.core.config import settings


@dataclass
class ParsedSection:
    text: str
    start_line: int = 1
    page: int | None = None


@dataclass
class ParsedDocument:
    sections: list[ParsedSection]


def too_much_text() -> str:
    return f"Document has more than {settings.max_extracted_chars} characters of text"
