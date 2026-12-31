from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from qdrant_client import AsyncQdrantClient

from app.agents.tools import conversation_search
from app.agents.tools.base import ToolContext
from app.core.config import settings
from app.db.models import Message
from app.retrieval import conversation_index as index

# local Qdrant mode has no payload indexes
pytestmark = pytest.mark.filterwarnings("ignore:Payload indexes")


class FakeEmbedder:
    async def embed_documents(self, texts):
        return [await self.embed_query(text) for text in texts]

    async def embed_query(self, text):
        return [1.0, float("needle" in text), 0.0, 0.0]


@pytest.fixture(autouse=True)
def qdrant(monkeypatch):
    client = AsyncQdrantClient(location=":memory:")
    monkeypatch.setattr(index, "get_qdrant_client", lambda: client)
    monkeypatch.setattr(index, "get_embedder", FakeEmbedder)
    monkeypatch.setattr(settings, "embedding_dimensions", 4)
    return client


def message(content, role="user"):
    return Message(
        id=uuid4(), role=role, content=content, created_at=datetime(2026, 1, 2, tzinfo=UTC)
    )


async def test_tiny_messages_are_skipped_and_payload_has_no_text(qdrant):
    conversation, long = uuid4(), message("the retry budget is 7 attempts")

    assert await index.index_messages(conversation, [message("  ok thanks   "), long]) == 1
    assert await index.index_messages(conversation, [long]) == 1

    records, _ = await qdrant.scroll(settings.conversation_index_collection)
    assert [str(r.id) for r in records] == [str(long.id)]
    assert set(records[0].payload) == {
        "conversation_id",
        "message_id",
        "role",
        "created_at",
        "chunk",
    }


async def test_search_is_scoped_deduped_and_excludes_ids():
    conversation, other = uuid4(), uuid4()
    long = message("needle " * 2000)
    short = message("a needle in a short message")
    await index.index_messages(conversation, [long, short])
    await index.index_messages(other, [message("a needle somewhere else")])

    found = [i for i, _ in await index.search(conversation, "needle", limit=5)]
    assert sorted(found) == sorted([long.id, short.id])
    assert [i for i, _ in await index.search(conversation, "needle", exclude_ids=[long.id])] == [
        short.id
    ]


async def test_delete_removes_one_conversation_and_survives_an_outage(monkeypatch):
    conversation, other = uuid4(), uuid4()
    await index.delete_conversation(conversation)  # no collection yet
    await index.index_messages(conversation, [message("a needle in a short message")])
    await index.index_messages(other, [message("a needle somewhere else")])

    await index.delete_conversation(conversation)
    assert await index.search(conversation, "needle") == []
    assert await index.search(other, "needle")

    monkeypatch.setattr(index, "get_qdrant_client", lambda: AsyncQdrantClient(port=1))
    await index.delete_conversation(other)


async def test_tool_returns_tagged_excerpts_of_the_matching_part(monkeypatch):
    conversation = uuid4()
    long = message("x" * 9000 + " needle", role="assistant")
    await index.index_messages(conversation, [long])

    @asynccontextmanager
    async def session():
        yield None

    class Messages:
        def __init__(self, _):
            pass

        async def list_by_ids(self, conversation_id, ids):
            return [long] if long.id in ids else []

    monkeypatch.setattr(conversation_search, "SessionLocal", session)
    monkeypatch.setattr(conversation_search, "MessageRepository", Messages)
    tool = conversation_search.conversation_search_tool()

    outcome = await tool.invoke({"query": "needle"}, ToolContext(conversation_id=conversation))
    header, text = outcome.content_for_llm.split("\n", 1)
    assert header == f"[msg {str(long.id)[:8]} · assistant · 2026-01-02]"
    assert text.startswith("... ") and text.endswith("needle")
    assert len(text) <= index.CHUNK_CHARS + 8

    for ctx in (ToolContext(), ToolContext(conversation_id=uuid4())):
        outcome = await tool.invoke({"query": "needle"}, ctx)
        assert outcome.content_for_llm == conversation_search.NOTHING
