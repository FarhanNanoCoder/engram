from app.core.exceptions import ValidationError
from app.ingestion.parsers.base import ParsedDocument, ParsedSection


def decode_text(content: bytes) -> str:
    if b"\x00" in content:
        raise ValidationError("File appears to be binary")
    text = content.decode("utf-8-sig", errors="replace")
    return text.replace("\r\n", "\n").replace("\r", "\n")


def parse_text(content: bytes) -> ParsedDocument:
    return ParsedDocument([ParsedSection(decode_text(content))])
