import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

import httpx2
from mcp import Client, MCPError
from mcp.client.oauth import AuthorizationRequiredError, OAuthError
from mcp.client.oauth import Challenge as OAuthChallenge
from mcp.client.sse import sse_client
from mcp.client.streamable_http import streamable_http_client
from mcp_types import CONNECTION_CLOSED, CallToolResult

from app.core.config import settings
from app.core.exceptions import UpstreamError
from app.core.text import strip_nul
from app.db.models import McpTransport

MAX_TOOL_PAGES = 20
MAX_ERROR_CHARS = 500


@dataclass(frozen=True)
class McpTarget:
    url: str
    transport: str
    headers: dict[str, str] = field(default_factory=dict, repr=False)
    auth: httpx2.Auth | None = field(default=None, repr=False)


def same_origin(first: str, second: str) -> bool:
    # parsed by the library that sends the request, so both agree on where headers go
    one, two = httpx2.URL(first), httpx2.URL(second)
    return (one.scheme, one.host, one.port) == (two.scheme, two.host, two.port)


class McpConnectionError(UpstreamError):
    """The server could not be reached, as opposed to one tool call going wrong."""


class McpAuthRequiredError(McpConnectionError):
    """The server answered 401 and there is no usable token."""

    def __init__(self, challenge: OAuthChallenge | None = None):
        super().__init__("Sign-in required")
        self.challenge = challenge


def _root(exc: BaseException) -> BaseException:
    while isinstance(exc, BaseExceptionGroup):
        exc = exc.exceptions[0]
    return exc


def _lost_connection(exc: BaseException) -> bool:
    exc = _root(exc)
    if isinstance(exc, MCPError):
        return exc.error.code == CONNECTION_CLOSED
    # a slow tool is not a dead server
    if isinstance(exc, httpx2.ReadTimeout):
        return False
    return isinstance(exc, httpx2.TransportError | httpx2.HTTPStatusError | ConnectionError)


def _describe(exc: BaseException) -> str:
    # never str() a transport error: it can carry the URL and its query string
    exc = _root(exc)
    if isinstance(exc, OAuthError):
        return strip_nul(str(exc)[:MAX_ERROR_CHARS])
    if isinstance(exc, TimeoutError | httpx2.TimeoutException):
        return f"Timed out after {settings.mcp_timeout_seconds:g}s"
    if isinstance(exc, httpx2.HTTPStatusError):
        return f"Server returned HTTP {exc.response.status_code}"
    if isinstance(exc, httpx2.RequestError):
        return "Could not connect to the server"
    if isinstance(exc, MCPError):
        return strip_nul(exc.error.message[:MAX_ERROR_CHARS])
    return f"MCP request failed ({type(exc).__name__})"


@asynccontextmanager
async def _connect(target: McpTarget) -> AsyncIterator[Client]:
    timeout = settings.mcp_timeout_seconds
    async with httpx2.AsyncClient(
        headers=target.headers, auth=target.auth, timeout=timeout
    ) as http:
        if target.transport == McpTransport.SSE:
            transport = sse_client(
                target.url,
                headers=target.headers,
                timeout=timeout,
                sse_read_timeout=timeout,
                auth=target.auth,
            )
        else:
            transport = streamable_http_client(target.url, http_client=http)
        async with Client(transport, cache=None, validate_tool_results=False) as client:
            yield client


def _failure(exc: BaseException, kind: type[UpstreamError]) -> UpstreamError:
    if isinstance(root := _root(exc), AuthorizationRequiredError):
        return McpAuthRequiredError(root.challenge)
    return kind(_describe(exc))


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
        raise _failure(exc, UpstreamError) from exc
    return strip_nul(list(tools.values()))


async def call_tool(target: McpTarget, name: str, arguments: dict) -> CallToolResult:
    connected = False
    try:
        async with asyncio.timeout(settings.mcp_timeout_seconds), _connect(target) as client:
            connected = True
            result = await client.call_tool(name, arguments)
    except Exception as exc:
        lost = not connected or _lost_connection(exc)
        raise _failure(exc, McpConnectionError if lost else UpstreamError) from exc
    return result
