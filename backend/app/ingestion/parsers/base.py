from dataclasses import dataclass


@dataclass
class ParsedSection:
    text: str
    start_line: int = 1
    page: int | None = None


@dataclass
class ParsedDocument:
    sections: list[ParsedSection]
