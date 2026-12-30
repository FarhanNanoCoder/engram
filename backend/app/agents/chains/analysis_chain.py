from langchain_core.language_models import BaseChatModel
from pydantic import BaseModel

from app.agents.chains.structured import invoke_structured
from app.agents.prompts import ANALYSIS_PROMPT
from app.agents.usage import TokenUsage
from app.retrieval.context import escape_source_tags


class CodeAnalysis(BaseModel):
    explanation: str
    dependencies: list[str]
    observations: list[str]


class AnalysisChain:
    def __init__(self, llm: BaseChatModel) -> None:
        self._llm = llm

    async def run(self, code: str, question: str, usage: TokenUsage) -> CodeAnalysis:
        prompt = ANALYSIS_PROMPT.format(question=question, code=escape_source_tags(code))
        return await invoke_structured(self._llm, CodeAnalysis, prompt, usage)
