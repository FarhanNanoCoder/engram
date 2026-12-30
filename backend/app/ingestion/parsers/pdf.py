from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from app.core.config import settings
from app.core.exceptions import ValidationError
from app.ingestion.parsers.base import ParsedDocument, ParsedSection, too_much_text


def parse_pdf(content: bytes) -> ParsedDocument:
    try:
        pages, size = [], 0
        for page in PdfReader(BytesIO(content)).pages:
            pages.append((page.extract_text() or "").replace("\x00", ""))
            # stop early, a small file can expand enormously
            if (size := size + len(pages[-1])) > settings.max_extracted_chars:
                raise ValidationError(too_much_text())
    except (PyPdfError, ValueError) as exc:
        raise ValidationError(f"Unreadable PDF: {exc}") from exc

    sections, line = [], 1
    for number, text in enumerate(pages, start=1):
        sections.append(ParsedSection(text, start_line=line, page=number))
        line += text.count("\n") + 1
    return ParsedDocument(sections)
