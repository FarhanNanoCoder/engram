from pydantic import Field

from app.agents.chains.analysis_chain import AnalysisChain
from app.agents.tools.base import ToolArgs, ToolContext, ToolOutcome, ToolSpec


class CodeAnalysisArgs(ToolArgs):
    code: str = Field(min_length=1, max_length=20000)
    question: str = Field(min_length=1, max_length=2000)


def code_analysis_tool(chain: AnalysisChain) -> ToolSpec:
    async def execute(args: CodeAnalysisArgs, ctx: ToolContext) -> ToolOutcome:
        result = await chain.run(args.code, args.question, ctx.usage)
        return ToolOutcome(
            result.model_dump_json(), summary=result.explanation[:200], label="analyzed code"
        )

    return ToolSpec(
        "analyze_code",
        "Explain a code snippet: implementation, dependencies and observations. Does not run it.",
        CodeAnalysisArgs,
        execute,
    )
