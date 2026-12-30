from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from app.core.exceptions import ValidationError
from app.ingestion.parsers.base import ParsedDocument, ParsedSection


def parse_pdf(content: bytes) -> ParsedDocument:
    try:
        pages = [page.extract_text() or "" for page in PdfReader(BytesIO(content)).pages]
    except (PyPdfError, ValueError) as exc:
        raise ValidationError(f"Unreadable PDF: {exc}") from exc

    sections, line = [], 1
    for number, text in enumerate(pages, start=1):
        sections.append(ParsedSection(text, start_line=line, page=number))
        line += text.count("\n") + 1
    return ParsedDocument(sections)
