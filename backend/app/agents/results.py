from dataclasses import dataclass, field

from app.schemas.chat import ContextBreakdown, ToolExecutionInfo


@dataclass
class ToolRun:
    info: ToolExecutionInfo
    summary: str | None


@dataclass
class AgentResult:
    answer: str = ""
    iterations: int = 0
    llm_ms: float = 0.0
    tool_runs: list[ToolRun] = field(default_factory=list)
    # input of the largest LLM call
    breakdown: ContextBreakdown | None = None
    # most history messages any call had to drop to fit the budget
    history_dropped: int = 0
