import json
import re
from html import escape

from mcp_types import CallToolResult

from app.retrieval.context import escape_source_tags

OUTPUT_TAG = re.compile(r"<(?=\s*/?\s*tool_output)", re.IGNORECASE)


def result_text(result: CallToolResult, max_chars: int) -> str:
    text = "\n".join(
        block.text if block.type == "text" else f"[{block.type} content omitted]"
        for block in result.content
    )
    if not text and result.structured_content is not None:
        text = json.dumps(result.structured_content)
    if len(text) > max_chars:
        text = f"{text[:max_chars]}\n[truncated]"
    return text


def wrap_output(server_name: str, text: str) -> str:
    safe = escape_source_tags(OUTPUT_TAG.sub("&lt;", text))
    return f'<tool_output source="mcp:{escape(server_name)}">\n{safe}\n</tool_output>'
