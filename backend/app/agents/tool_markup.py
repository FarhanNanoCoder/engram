"""Tool calls that a model wrote as text (Qwen3-Coder, Hermes, Nemotron) instead of calling."""

import json
import re
from uuid import uuid4

from app.agents.citations import CODE

# <tool_call>{json} or <tool_call><function=..>, closed or cut off; also without the opening tag
_MARKUP = re.compile(
    r"<tool_call>\s*(?:(?=\{|<function=).*?(?:</tool_call>|\Z)|\Z)"
    r"|<function=[^>\s]+>.*?</function>(?:\s*</tool_call>)?",
    re.DOTALL,
)
_FUNCTION = re.compile(r"<function=([^>\s]+)>(.*?)(?:</function>|\Z)", re.DOTALL)
_PARAMETER = re.compile(r"<parameter=([^>\s]+)>(.*?)(?:</parameter>|(?=<parameter=)|\Z)", re.DOTALL)


def _matches(text: str) -> list[re.Match]:
    """Markup in prose; inside code it is being quoted, not called."""
    code = [m.span() for m in CODE.finditer(text)]
    return [m for m in _MARKUP.finditer(text) if not any(a <= m.start() < b for a, b in code)]


def strip_tool_markup(text: str) -> str:
    for match in reversed(_matches(text)):
        text = text[: match.start()] + text[match.end() :]
    return text.strip()


def parse_tool_calls(text: str, tools: list[dict]) -> list[dict]:
    """Calls to the given tools found in the text; anything else stays text."""
    schemas = {t["function"]["name"]: t["function"]["parameters"] for t in tools}
    calls = []
    for match in _matches(text):
        for name, args in _parse(match[0], schemas):
            if name in schemas and isinstance(args, dict):
                calls.append({"name": name, "args": args, "id": uuid4().hex[:9]})
    return calls


def _parse(markup: str, schemas: dict) -> list[tuple]:
    if functions := _FUNCTION.findall(markup):
        return [(name, _arguments(body, schemas.get(name, {}))) for name, body in functions]
    body = markup.removeprefix("<tool_call>").removesuffix("</tool_call>")
    try:
        call = json.loads(body)
        args = call.get("arguments", {})
        return [(call["name"], json.loads(args) if isinstance(args, str) else args)]
    except (ValueError, KeyError, TypeError, AttributeError):
        return []


def _arguments(body: str, schema: dict) -> dict:
    args = {}
    for key, value in _PARAMETER.findall(body):
        value = value.strip("\n")
        if schema.get("properties", {}).get(key, {}).get("type") != "string":
            try:
                value = json.loads(value)
            except ValueError:
                pass
        args[key] = value
    return args
