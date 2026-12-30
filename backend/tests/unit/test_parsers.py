from io import BytesIO

import pytest
from pypdf import PdfWriter

from app.core.exceptions import ValidationError
from app.db.models.enums import SourceType
from app.ingestion.parsers.registry import parse, source_type_for


def test_source_types():
    assert source_type_for("A.PDF") == SourceType.PDF
    assert source_type_for("a.markdown") == SourceType.MARKDOWN
    assert source_type_for("a.txt") == SourceType.TEXT
    assert source_type_for("src/a.ts") == SourceType.CODE


def test_newlines_are_normalized():
    assert parse("a.txt", b"one\r\ntwo\rthree").sections[0].text == "one\ntwo\nthree"


def test_pdf_pages_become_sections():
    writer, buffer = PdfWriter(), BytesIO()
    writer.add_blank_page(100, 100)
    writer.add_blank_page(100, 100)
    writer.write(buffer)
    assert [s.page for s in parse("a.pdf", buffer.getvalue()).sections] == [1, 2]


@pytest.mark.parametrize("path,content", [("a.pdf", b"not a pdf"), ("a.py", b"\x00\x01")])
def test_unreadable_content_is_rejected(path, content):
    with pytest.raises(ValidationError):
        parse(path, content)
