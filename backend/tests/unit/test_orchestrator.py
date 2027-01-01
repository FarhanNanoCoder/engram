import json
from types import SimpleNamespace
from uuid import uuid4

import pytest
from langchain_core.messages import AIMessage, AIMessageChunk

from app.agents import orchestrator as module
from app.agents.agent_loop import AgentLoop
from app.agents.tools.factory import build_registry
from app.core.config import settings
from app.core.exceptions import NotFoundError
from app.schemas.chat import ChatRequest
from app.schemas.search import SearchResult

HIT = SearchResult(
    chunk_id=uuid4(),
    document_id=uuid4(),
    document_name="auth.md",
    source_type="markdown",
    file_path="auth.md",
    start_line=1,
    end_line=3,
    chunk_type="section",
    content="Tokens expire after 15 minutes.",
    score=0.8,
)


class FakeLLM:
    def __init__(self, *replies):
        self.replies = list(replies)

    def bind_tools(self, _):
        return self

    async def astream(self, messages):
        reply = self.replies.pop(0)
        yield AIMessageChunk(
            content=reply.content,
            tool_call_chunks=[
                {"name": c["name"], "args": json.dumps(c["args"]), "id": c["id"], "index": i}
                for i, c in enumerate(reply.tool_calls)
            ],
            usage_metadata=reply.usage_metadata,
        )


class FakeRetrieval:
    async def search(self, query, filters=None):
        return [HIT]


class FakeSession:
    open = False

    async def commit(self):
        self.open = False

    async def close(self):
        self.open = False


def fake_repositories(monkeypatch) -> list:
    saved = []

    class Conversations:
        def __init__(self, _):
            pass

        async def create(self, title, user_id):
            return SimpleNamespace(id=uuid4(), title=title)

        async def get(self, conversation_id, lock=False):
            return SimpleNamespace(id=conversation_id, title=None)

        async def touch(self, conversation, title=None):
            pass

    class Messages(Conversations):
        async def add(self, conversation_id, role, content, meta=None):
            saved.append((role, content))
            return SimpleNamespace(id=uuid4())

        async def count(self, conversation_id):
            return 0

    class Executions(Conversations):
        async def add(self, conversation_id, tool_name, *args, **kwargs):
            saved.append((tool_name, kwargs["message_id"] is not None))

    async def no_history(*_):
        return [], None

    monkeypatch.setattr(module, "ConversationRepository", Conversations)
    monkeypatch.setattr(module, "MessageRepository", Messages)
    monkeypatch.setattr(module, "ToolExecutionRepository", Executions)
    monkeypatch.setattr(module, "load_history", no_history)
    monkeypatch.setattr(module, "schedule_memory_update", lambda *_: None)
    monkeypatch.setattr(module, "schedule_title", lambda *_: None)
    return saved


def tool_call(name, args, call_id):
    return {"name": name, "args": args, "id": call_id}


async def test_tool_loop_cites_and_persists(monkeypatch):
    saved = fake_repositories(monkeypatch)
    llm = FakeLLM(
        AIMessage(
            "",
            tool_calls=[
                tool_call("search_documentation", {"query": "token"}, "1"),
                tool_call("run_shell", {}, "2"),
            ],
            usage_metadata={"input_tokens": 5, "output_tokens": 2, "total_tokens": 7},
        ),
        AIMessage("15 minutes [1]."),
    )
    loop = AgentLoop(llm, build_registry(llm, FakeRetrieval(), None))
    selected = []

    async def resolve(provider, model):
        return provider, model

    async def loop_for(provider, model):
        selected.append((provider, model))
        return loop

    monkeypatch.setattr(module, "resolve", resolve)
    monkeypatch.setattr(settings, "ollama_context_length", 32768)

    response = await module.ChatOrchestrator(loop_for).chat(
        FakeSession(),
        ChatRequest(message="How long do tokens live?", provider="ollama", model="m"),
    )

    assert selected == [("ollama", "m")]
    assert (response.metadata.provider, response.metadata.model) == ("ollama", "m")

    assert response.answer == "15 minutes [1]."
    assert [s.index for s in response.sources] == [1]
    assert [e.status for e in response.tool_executions] == ["completed", "failed"]
    assert (response.metadata.iterations, response.metadata.prompt_tokens) == (2, 5)
    assert [s[0] for s in saved] == ["user", "assistant", "search_documentation", "run_shell"]
    assert saved[-1][1]

    context = response.metadata.context
    assert (context.context_window, context.retrieved_chunks) == (32768, 1)
    assert context.breakdown.tool_results and context.breakdown.completion
    assert context.used_tokens == context.breakdown.total


async def test_no_session_is_open_during_the_llm_call_and_deletion_is_a_404(monkeypatch):
    saved = fake_repositories(monkeypatch)
    session = FakeSession()

    class Artifacts:
        def __init__(self, _):
            pass

        async def list_recent(self, conversation_id, limit):
            return []

    monkeypatch.setattr(module, "ArtifactRepository", Artifacts)
    rows = {"c": SimpleNamespace(id=uuid4(), title="t")}

    class Conversations:
        def __init__(self, used):
            self.used = used

        async def get(self, conversation_id, lock=False):
            self.used.open = True
            return rows.get("c")

    class DeletingLLM(FakeLLM):
        async def astream(self, messages):
            assert not session.open
            rows.clear()
            yield AIMessageChunk(content="answer")

    async def resolve(provider, model):
        return "ollama", "m"

    async def loop_for(provider, model):
        llm = DeletingLLM()
        return AgentLoop(llm, build_registry(llm, FakeRetrieval(), None))

    monkeypatch.setattr(module, "ConversationRepository", Conversations)
    monkeypatch.setattr(module, "resolve", resolve)

    with pytest.raises(NotFoundError):
        await module.ChatOrchestrator(loop_for).chat(
            session, ChatRequest(conversation_id=uuid4(), message="hi")
        )
    assert saved == []
