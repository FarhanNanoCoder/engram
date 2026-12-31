from collections.abc import Iterable
from dataclasses import dataclass
from uuid import UUID

from app.agents.tools.base import ToolContext, ToolOutcome
from app.core.config import settings
from app.core.exceptions import UpstreamError
from app.db.models import McpServer, McpStatus
from app.db.repositories import McpServerRepository
from app.db.session import SessionLocal
from app.mcp.client import (
    McpAuthRequiredError,
    McpConnectionError,
    McpTarget,
    call_tool,
)
from app.mcp.naming import exposed_names
from app.mcp.results import result_text, wrap_output
from app.mcp.service import flag_unreadable, record_call, target_of

SUMMARY_LENGTH = 200


def _object_schema(schema: dict) -> dict:
    if schema.get("type", "object") != "object":
        schema = {}
    return {**schema, "type": "object", "properties": schema.get("properties", {})}


@dataclass(frozen=True)
class McpTool:
    name: str
    description: str
    parameters: dict
    server_id: UUID
    server_name: str
    tool_name: str
    target: McpTarget

    async def invoke(self, args: dict, ctx: ToolContext) -> ToolOutcome:
        try:
            result = await call_tool(self.target, self.tool_name, args)
        except McpAuthRequiredError as exc:
            await record_call(self.server_id, exc.message, McpStatus.NEEDS_AUTH)
            return self._failed(exc.message)
        except McpConnectionError as exc:
            await record_call(self.server_id, exc.message)
            return self._failed(exc.message)
        except UpstreamError as exc:
            return self._failed(exc.message)
        await record_call(self.server_id, None)
        text = result_text(result, settings.mcp_max_result_chars)
        if result.is_error:
            return self._failed(text or "The tool reported an error")
        size = f"{len(text) / 1000:.1f}k" if len(text) >= 1000 else str(len(text))
        return ToolOutcome(
            wrap_output(self.server_name, text), text[:SUMMARY_LENGTH], label=f"MCP: {size} chars"
        )

    def _failed(self, message: str) -> ToolOutcome:
        content = f"Error: {wrap_output(self.server_name, message)}"
        return ToolOutcome(content, None, error=message)


def mcp_tools(servers: Iterable[McpServer]) -> list[McpTool]:
    servers = list(servers)
    names = exposed_names(servers)
    tools = []
    for server in servers:
        if not server.enabled or flag_unreadable(server) or server.status != McpStatus.CONNECTED:
            continue
        target = target_of(server)
        tools.extend(
            McpTool(
                name=names[server.id, tool["name"]],
                description=f"[MCP: {server.name}] {tool['description']}",
                parameters=_object_schema(tool["input_schema"]),
                server_id=server.id,
                server_name=server.name,
                tool_name=tool["name"],
                target=target,
            )
            for tool in server.tools
            if tool["name"] not in server.disabled_tools
        )
    return tools


async def load_mcp_tools() -> list[McpTool]:
    async with SessionLocal() as session:
        tools = mcp_tools(await McpServerRepository(session).list())
        await session.commit()
        return tools
