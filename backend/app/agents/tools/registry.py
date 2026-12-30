from pydantic import ValidationError as ArgsError

from app.agents.tools.base import ToolContext, ToolOutcome, ToolSpec
from app.core.exceptions import ValidationError


class ToolRegistry:
    def __init__(self, specs: list[ToolSpec]) -> None:
        self._specs = {spec.name: spec for spec in specs}

    def definitions(self) -> list[dict]:
        return [
            {
                "type": "function",
                "function": {
                    "name": spec.name,
                    "description": spec.description,
                    "parameters": spec.args_model.model_json_schema(),
                },
            }
            for spec in self._specs.values()
        ]

    async def execute(self, name: str, args: dict, ctx: ToolContext) -> ToolOutcome:
        spec = self._specs.get(name)
        if spec is None:
            raise ValidationError(f"Unknown tool: {name}")
        try:
            parsed = spec.args_model.model_validate(args)
        except ArgsError as exc:
            details = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
            raise ValidationError(f"Invalid arguments for {name}: {details}") from exc
        return await spec.execute(parsed, ctx)
