"""Against the real database, inside a transaction that is rolled back."""

import json
from datetime import UTC, datetime

import pytest
from httpx import ASGITransport, AsyncClient
from langchain_core.messages import AIMessageChunk
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.agents import memory
from app.agents import orchestrator as module
from app.agents.agent_loop import AgentLoop
from app.agents.events import TurnRecorder
from app.agents.tools import artifacts as tools
from app.agents.tools.base import ToolContext
from app.agents.tools.factory import build_registry
from app.agents.tools.registry import ToolRegistry
from app.core.config import settings
from app.core.exceptions import NotFoundError, ValidationError
from app.db.models import Artifact, ArtifactVersion
from app.db.repositories import ArtifactRepository, ConversationRepository, MessageRepository
from app.db.session import get_session
from app.main import app
from app.schemas.chat import ChatRequest
from tests.unit.test_orchestrator import FakeRetrieval


@pytest.fixture
async def sessions(monkeypatch):
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        connection = await engine.connect()
        await connection.execute(text("SELECT 1 FROM artifacts LIMIT 1"))
    except Exception:
        await engine.dispose()
        pytest.skip("needs a migrated database")
    maker = async_sessionmaker(
        connection, expire_on_commit=False, join_transaction_mode="create_savepoint"
    )
    monkeypatch.setattr(tools, "SessionLocal", maker)
    yield maker
    await connection.rollback()
    await connection.close()
    await engine.dispose()


async def new_chat(sessions):
    async with sessions() as session:
        conversation = await ConversationRepository(session).create("artifact test")
        await session.commit()
        return conversation.id


async def run(name, args, ctx):
    return await ToolRegistry(tools.artifact_tools()).execute(name, args, ctx)


async def test_tools_version_and_check_ownership_and_size(sessions, monkeypatch):
    ctx = ToolContext(conversation_id=await new_chat(sessions))
    args = {"title": " Price\ntable ", "type": "code", "content": "  a\x00b", "language": "py"}
    created = (await run("create_artifact", args, ctx)).artifact
    assert (created.version, created.action, created.title) == (1, "created", "Price table")
    key = {"artifact_id": str(created.artifact_id)}

    updated = (await run("update_artifact", {**key, "content": "v2"}, ctx)).artifact
    assert (updated.version, updated.action, updated.title) == (2, "updated", "Price table")
    assert (await run("get_artifact", key, ctx)).content_for_llm == "v2"
    assert (await run("get_artifact", {**key, "version": 1}, ctx)).content_for_llm == "  ab"

    other = ToolContext(conversation_id=await new_chat(sessions))
    for name, extra in (("get_artifact", {}), ("update_artifact", {"content": "x"})):
        with pytest.raises(NotFoundError):
            await run(name, {**key, **extra}, other)

    monkeypatch.setattr(settings, "artifact_max_bytes", 4)
    for content in ("12345", "éée", "   "):
        with pytest.raises(ValidationError):
            await run("update_artifact", {**key, "content": content}, ctx)


async def test_api_filters_search_pages_and_cascades(sessions):
    chat = await new_chat(sessions)
    async with sessions() as session:
        repository = ArtifactRepository(session)
        rows = [("Beta page", "html", "<p>zebra</p>"), ("alpha_doc", "markdown", "hello")]
        for day, (title, kind, content) in enumerate(rows, start=1):
            artifact = await repository.create(chat, title, kind, content)
            artifact.updated_at = datetime(2026, 1, day, tzinfo=UTC)
        await session.commit()

    async def override():
        async with sessions() as session:
            yield session

    app.dependency_overrides[get_session] = override
    base = f"/api/v1/artifacts?conversation_id={chat}"
    try:
        async with AsyncClient(transport=ASGITransport(app), base_url="http://localhost") as client:

            async def titles(query=""):
                body = (await client.get(base + query)).json()
                return [i["title"] for i in body["items"]], body["total"]

            assert await titles() == (["alpha_doc", "Beta page"], 2)
            assert await titles("&sort=title") == (["alpha_doc", "Beta page"], 2)
            assert await titles("&type=html") == (["Beta page"], 1)
            assert await titles("&q=BETA") == (["Beta page"], 1)
            assert await titles("&q=zebra") == (["Beta page"], 1)
            # two characters search titles only, and wildcards are literal
            assert await titles("&q=ze") == ([], 0)
            assert await titles("&q=a_d") == (["alpha_doc"], 1)
            assert await titles("&q=%25") == ([], 0)
            assert await titles("&limit=1&offset=1") == (["Beta page"], 2)

            item = (await client.get(base + "&type=html")).json()["items"][0]
            url = f"/api/v1/artifacts/{item['id']}"
            detail = (await client.get(url)).json()
            assert detail["content"] == "<p>zebra</p>"
            assert detail["conversation_title"] == "artifact test"
            assert [v["version"] for v in detail["versions"]] == [1]
            assert (await client.get(url + "?version=9")).status_code == 404
            renamed = await client.patch(url, json={"title": " New "})
            assert renamed.json()["title"] == "New"
            assert (await client.patch(url, json={"title": " "})).status_code == 422
            assert (await client.delete(url)).status_code == 204
            assert (await client.get(url)).status_code == 404

            assert (await client.delete(f"/api/v1/conversations/{chat}")).status_code == 204
            assert await titles() == ([], 0)
    finally:
        app.dependency_overrides.clear()
    async with sessions() as session:
        left = await session.scalars(
            select(ArtifactVersion).join(Artifact).where(Artifact.conversation_id == chat)
        )
        assert list(left) == []


async def test_turn_emits_the_event_saves_meta_and_lists_the_artifact(sessions, monkeypatch):
    async def resolve(provider, model):
        return "ollama", "m"

    async def no_recall(*_, **__):
        return []

    monkeypatch.setattr(module, "resolve", resolve)
    monkeypatch.setattr(module, "schedule_memory_update", lambda *_: None)
    monkeypatch.setattr(module, "schedule_title", lambda *_: None)
    monkeypatch.setattr(memory, "_recall", no_recall)
    content = "<html>" + "x" * 2000 + "</html>"
    args = json.dumps({"title": "Prices", "type": "html", "content": content})
    call = {"name": "create_artifact", "args": args, "id": "1", "index": 0}
    prompts = []

    class LLM:
        replies = [
            AIMessageChunk(content="", tool_call_chunks=[call]),
            AIMessageChunk(content="Done."),
            AIMessageChunk(content="Yes."),
        ]

        def bind_tools(self, _):
            return self

        async def astream(self, messages):
            prompts.append([m.text for m in messages])
            yield self.replies.pop(0)

    llm = LLM()

    async def loop_for(provider, model):
        return AgentLoop(llm, build_registry(llm, FakeRetrieval(), None))

    agent = module.ChatOrchestrator(loop_for)
    events = []
    turn = TurnRecorder(lambda name, data: events.append((name, data)))
    async with sessions() as session:
        response = await agent.chat(session, ChatRequest(message="make it"), None, turn)

    names = [name for name, _ in events]
    assert names.index("artifact") == names.index("tool_end") + 1
    event = dict(events)["artifact"]
    assert set(event) == {"artifact_id", "version", "title", "type", "language", "action"}
    assert (event["version"], event["action"], event["type"]) == (1, "created", "html")
    assert len(response.trace[0].input["content"]) < 600

    async with sessions() as session:
        saved = await MessageRepository(session).get(response.message_id)
        version = (await ArtifactRepository(session).versions(event["artifact_id"]))[0]
        assert saved.meta["artifacts"] == [event]
        assert version.message_id == response.message_id

    async with sessions() as session:
        follow_up = ChatRequest(conversation_id=response.conversation_id, message="still there?")
        answer = await agent.chat(session, follow_up)
    line = f"- {event['artifact_id']} · Prices · html · v1"
    assert any(line in m for m in prompts[-1])
    assert answer.metadata.context.breakdown.artifacts
