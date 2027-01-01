from collections.abc import Sequence

from langchain_core.language_models import BaseChatModel

from app.agents.chains.analysis_chain import AnalysisChain
from app.agents.chains.summary_chain import SummaryChain
from app.agents.tools.artifacts import artifact_tools
from app.agents.tools.code_analysis import code_analysis_tool
from app.agents.tools.conversation_search import conversation_search_tool
from app.agents.tools.document_search import document_search_tool
from app.agents.tools.document_summary import document_summary_tool
from app.agents.tools.mcp_tool import McpTool
from app.agents.tools.registry import ToolRegistry
from app.agents.tools.repository_search import repository_search_tool
from app.retrieval.service import RetrievalService
from app.retrieval.vector_store import VectorStore


def build_registry(
    llm: BaseChatModel,
    retrieval: RetrievalService,
    store: VectorStore,
    mcp_tools: Sequence[McpTool] = (),
) -> ToolRegistry:
    return ToolRegistry(
        [
            document_search_tool(retrieval),
            repository_search_tool(retrieval),
            document_summary_tool(SummaryChain(llm, store)),
            code_analysis_tool(AnalysisChain(llm)),
            conversation_search_tool(),
            *artifact_tools(),
            *mcp_tools,
        ]
    )
