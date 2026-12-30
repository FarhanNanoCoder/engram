from uuid import UUID

from langchain_core.language_models import BaseChatModel
from pydantic import BaseModel

from app.agents.chains.structured import invoke_structured
from app.agents.prompts import SUMMARY_PROMPT
from app.agents.usage import TokenUsage
from app.core.config import settings
from app.core.exceptions import NotFoundError
from app.core.tokens import count_tokens
from app.retrieval.context import escape_source_tags
from app.retrieval.vector_store import VectorStore


class DocumentSummary(BaseModel):
    summary: str
    key_concepts: list[str]
    key_decisions: list[str]


class SummaryChain:
    def __init__(self, llm: BaseChatModel, store: VectorStore) -> None:
        self._llm = llm
        self._store = store

    async def run(self, document_id: UUID, usage: TokenUsage) -> tuple[str, DocumentSummary]:
        chunks = await self._store.list_document_chunks(document_id)
        if not chunks:
            raise NotFoundError("Document has no indexed content")
        parts, remaining = [], settings.context_token_budget
        for chunk in chunks:
            remaining -= count_tokens(chunk["content"])
            if remaining < 0:
                break
            parts.append(f"[{chunk['file_path']}]\n{chunk['content']}")
        name = chunks[0]["document_name"]
        prompt = SUMMARY_PROMPT.format(
            name=escape_source_tags(name).replace('"', "'"),
            content=escape_source_tags("\n\n".join(parts)),
        )
        return name, await invoke_structured(self._llm, DocumentSummary, prompt, usage)
