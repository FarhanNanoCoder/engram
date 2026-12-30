from collections.abc import Sequence

from app.agents.tools.base import ToolContext, ToolOutcome, ToolSpec
from app.agents.tools.mcp_tool import McpTool
from app.core.exceptions import ValidationError


class ToolRegistry:
    def __init__(self, specs: Sequence[ToolSpec | McpTool]) -> None:
        self._specs = {spec.name: spec for spec in specs}

    def definitions(self) -> list[dict]:
        return [
            {
                "type": "function",
                "function": {
                    "name": spec.name,
                    "description": spec.description,
                    "parameters": spec.parameters,
                },
            }
            for spec in self._specs.values()
        ]

    async def execute(self, name: str, args: dict, ctx: ToolContext) -> ToolOutcome:
        spec = self._specs.get(name)
        if spec is None:
            raise ValidationError(f"Unknown tool: {name}")
        return await spec.invoke(args, ctx)
