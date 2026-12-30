import re
from collections.abc import Callable
from html import escape

from app.core.config import settings
from app.core.tokens import count_tokens
from app.schemas.search import SearchResult

SOURCE_TAG = re.compile(r"<(?=\s*/?\s*source)", re.IGNORECASE)


def escape_source_tags(text: str) -> str:
    return SOURCE_TAG.sub("&lt;", text)


def location_of(result: SearchResult) -> str:
    return f"{result.file_path}:{result.start_line}-{result.end_line}"


def _block(index: int, result: SearchResult) -> str:
    return (
        f'<source id="{index}" document="{escape(result.document_name)}" '
        f'document_id="{result.document_id}" location="{escape(location_of(result))}">\n'
        f"{escape_source_tags(result.content)}\n</source>"
    )


class ContextBuilder:
    def __init__(self, token_budget: int | None = None) -> None:
        self._budget = token_budget or settings.context_token_budget

    def build(
        self, results: list[SearchResult], index_of: Callable[[SearchResult], int] | None = None
    ) -> tuple[str, list[SearchResult]]:
        blocks: list[str] = []
        used: list[SearchResult] = []
        remaining = self._budget
        for result in results:
            cost = count_tokens(_block(0, result))
            if cost > remaining:
                continue
            remaining -= cost
            used.append(result)
            blocks.append(_block(index_of(result) if index_of else len(used), result))
        return "\n\n".join(blocks), used
