import re

from app.ingestion.parsers.base import ParsedDocument, ParsedSection
from app.ingestion.parsers.text import decode_text

FRONT_MATTER = re.compile(r"\A---\n.*?\n---\n", re.DOTALL)


def parse_markdown(content: bytes) -> ParsedDocument:
    # front matter is blanked rather than removed so line numbers stay true
    text = FRONT_MATTER.sub(lambda m: "\n" * m.group().count("\n"), decode_text(content))
    return ParsedDocument([ParsedSection(text)])
