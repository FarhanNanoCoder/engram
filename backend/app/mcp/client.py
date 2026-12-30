import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

import httpx2
from mcp import Client, MCPError
from mcp.client.sse import sse_client
from mcp.client.streamable_http import streamable_http_client
from mcp_types import CallToolResult

from app.core.config import settings
from app.core.exceptions import UpstreamError
from app.db.models import McpTransport

MAX_TOOL_PAGES = 20
MAX_ERROR_CHARS = 500


@dataclass(frozen=True)
class McpTarget:
    url: str
    transport: str
    headers: dict[str, str] = field(default_factory=dict, repr=False)


def _describe(exc: BaseException) -> str:
    # never str() a transport error: it can carry the URL and its query string
    while isinstance(exc, BaseExceptionGroup):
        exc = exc.exceptions[0]
    if isinstance(exc, TimeoutError | httpx2.TimeoutException):
        return f"Timed out after {settings.mcp_timeout_seconds:g}s"
    if isinstance(exc, httpx2.HTTPStatusError):
        return f"Server returned HTTP {exc.response.status_code}"
    if isinstance(exc, httpx2.RequestError):
        return "Could not connect to the server"
    if isinstance(exc, MCPError):
        return exc.error.message[:MAX_ERROR_CHARS]
    return f"MCP request failed ({type(exc).__name__})"


@asynccontextmanager
async def _connect(target: McpTarget) -> AsyncIterator[Client]:
    timeout = settings.mcp_timeout_seconds
    async with httpx2.AsyncClient(headers=target.headers, timeout=timeout) as http:
        if target.transport == McpTransport.SSE:
            transport = sse_client(
                target.url, headers=target.headers, timeout=timeout, sse_read_timeout=timeout
            )
        else:
            transport = streamable_http_client(target.url, http_client=http)
        async with Client(transport, cache=None, validate_tool_results=False) as client:
            yield client


async def list_tools(target: McpTarget) -> list[dict]:
    try:
        async with asyncio.timeout(settings.mcp_timeout_seconds), _connect(target) as client:
            tools, cursor = {}, None
            for _ in range(MAX_TOOL_PAGES):
                page = await client.list_tools(cursor=cursor)
                for tool in page.tools:
                    tools[tool.name] = {
                        "name": tool.name,
                        "description": tool.description or "",
                        "input_schema": tool.input_schema,
                    }
                if not (cursor := page.next_cursor):
                    break
    except Exception as exc:
        raise UpstreamError(_describe(exc)) from exc
    return list(tools.values())


async def call_tool(target: McpTarget, name: str, arguments: dict) -> CallToolResult:
    try:
        async with asyncio.timeout(settings.mcp_timeout_seconds), _connect(target) as client:
            result = await client.call_tool(name, arguments)
    except Exception as exc:
        raise UpstreamError(_describe(exc)) from exc
    return result
