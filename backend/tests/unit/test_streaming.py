import asyncio
import json
from types import SimpleNamespace
from uuid import uuid4

import pytest
from langchain_core.messages import AIMessageChunk
from pydantic import ValidationError as PydanticError

from app.agents import memory
from app.agents import orchestrator as module
from app.agents.agent_loop import AgentLoop
from app.agents.events import TurnRecorder
from app.agents.llm import ReasoningChatOpenAI
from app.agents.think import ThinkSplitter
from app.agents.tool_markup import parse_tool_calls, strip_tool_markup
from app.agents.tools.factory import build_registry
from app.api.routes import chat as route
from app.core.config import settings
from app.core.exceptions import NotFoundError, ValidationError
from app.schemas.chat import ChatRequest
from tests.unit.test_orchestrator import HIT, FakeRetrieval


def split(chunks):
    splitter = ThinkSplitter()
    parts = [p for chunk in chunks for p in splitter.feed(chunk)] + splitter.flush()
    merged = []
    for kind, text in parts:
        if merged and merged[-1][0] == kind:
            merged[-1] = (kind, merged[-1][1] + text)
        else:
            merged.append((kind, text))
    return merged


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("plain answer", [("answer", "plain answer")]),
        ("<think>why</think>yes", [("thinking", "why"), ("answer", "yes")]),
        ("why</think>yes", [("answer", "why"), ("reset", ""), ("answer", "yes")]),
        ("a<think>b</think>c", [("answer", "a"), ("thinking", "b"), ("answer", "c")]),
        ("<think>cut off", [("thinking", "cut off")]),
        ("x < y </thin", [("answer", "x < y </thin")]),
        ("<think>a </b> c</think>d", [("thinking", "a </b> c"), ("answer", "d")]),
    ],
)
def test_splitter_at_every_chunk_size(text, expected):
    for size in range(1, len(text) + 1):
        chunks = [text[i : i + size] for i in range(0, len(text), size)]
        assert split(chunks) == expected, size


@pytest.mark.parametrize("field", ["reasoning", "reasoning_content"])
def test_reasoning_delta_survives_conversion(field):
    llm = ReasoningChatOpenAI(model="m", api_key="k")
    # the shape Ollama and OpenRouter stream
    chunk = {"choices": [{"index": 0, "delta": {"content": "", field: "hmm"}}]}
    generation = llm._convert_chunk_to_generation_chunk(chunk, AIMessageChunk, {})
    assert generation.message.additional_kwargs == {"reasoning_content": "hmm"}


def thought(text):
    return AIMessageChunk(content="", additional_kwargs={"reasoning_content": text})


def text(content):
    return AIMessageChunk(content=content)


def search_call():
    args = json.dumps({"query": "token"})
    return AIMessageChunk(
        content="",
        tool_call_chunks=[{"name": "search_documentation", "args": args, "id": "1", "index": 0}],
    )


class StreamingLLM:
    """Each call replays a list of chunks; None hangs until cancelled."""

    def __init__(self, *calls):
        self.calls = list(calls)

    def bind_tools(self, _):
        return self

    async def astream(self, messages):
        for chunk in self.calls.pop(0):
            if chunk is None:
                await asyncio.sleep(60)
            if isinstance(chunk, Exception):
                raise chunk
            yield chunk


@pytest.fixture
def db(monkeypatch):
    conversations, messages, deleted = {}, [], []

    class Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            pass

        async def commit(self):
            pass

        close = rollback = commit

    class Repository:
        def __init__(self, _):
            pass

        async def create(self, title, user_id):
            row = SimpleNamespace(id=uuid4(), title=title)
            conversations[row.id] = row
            return row

        async def get(self, conversation_id, lock=False):
            return conversations.get(conversation_id)

        async def delete(self, conversation):
            del conversations[conversation.id]

        async def touch(self, conversation, title=None):
            pass

    class Messages(Repository):
        async def add(self, conversation_id, role, content, meta=None):
            messages.append(SimpleNamespace(id=uuid4(), role=role, content=content, meta=meta))
            return messages[-1]

        async def get(self, message_id):
            return next((m for m in messages if m.id == message_id), None)

        async def list_for_conversation(self, conversation_id, limit=None):
            return list(messages)

        async def count(self, conversation_id):
            return len(messages)

    class Executions(Repository):
        async def add(self, *args, **kwargs):
            pass

        async def delete_for_message(self, message_id):
            deleted.append(message_id)

    async def resolve(provider, model):
        return "ollama", "m"

    class Artifacts(Repository):
        async def list_recent(self, conversation_id, limit):
            return []

    monkeypatch.setattr(module, "resolve", resolve)
    monkeypatch.setattr(module, "ArtifactRepository", Artifacts)
    monkeypatch.setattr(module, "ConversationRepository", Repository)

    class Memories(Repository):
        async def get(self, conversation_id):
            return None

    monkeypatch.setattr(module, "MessageRepository", Messages)
    monkeypatch.setattr(memory, "MessageRepository", Messages)
    monkeypatch.setattr(memory, "ConversationMemoryRepository", Memories)
    monkeypatch.setattr(module, "schedule_memory_update", lambda *_: None)
    monkeypatch.setattr(module, "schedule_title", lambda *_: None)
    monkeypatch.setattr(module, "ToolExecutionRepository", Executions)
    monkeypatch.setattr(route, "SessionLocal", Session)
    return SimpleNamespace(
        conversations=conversations, messages=messages, deleted=deleted, session=Session
    )


def orchestrator(llm):
    async def loop_for(provider, model):
        return AgentLoop(llm, build_registry(llm, FakeRetrieval(), None))

    return module.ChatOrchestrator(loop_for)


def parse(block):
    event, data = block.removesuffix("\n\n").split("\n")
    return event.removeprefix("event: "), json.loads(data.removeprefix("data: "))


async def collect(llm):
    stream = route.event_stream(orchestrator(llm), ChatRequest(message="q"), None)
    return [parse(block) async for block in stream]


async def test_events_are_ordered_and_trace_is_saved(db):
    llm = StreamingLLM(
        [thought("need "), thought("docs"), text("Let me look."), search_call()],
        [thought("found it"), text("15 min "), text("[1].")],
    )
    events = await collect(llm)

    assert [name for name, _ in events] == [
        "start",
        "thinking",
        "thinking",
        "answer",
        "answer_reset",
        "tool_start",
        "tool_end",
        "thinking",
        "answer",
        "answer",
        "done",
    ]
    assert events[0][1]["created"] is True
    assert events[6][1]["summary"] == "1 chunks from 1 documents"
    assert events[6][1]["retrieved_chunks"] == 1

    response = events[-1][1]["response"]
    assert response["answer"] == "15 min [1]."
    assert response["stopped"] is False
    assert [(i["type"], i.get("step"), i.get("text")) for i in response["trace"]] == [
        ("thinking", 1, "need docs\n\nLet me look."),
        ("tool", None, None),
        ("thinking", 2, "found it"),
    ]
    assert db.messages[-1].meta["trace"] == response["trace"]


async def test_chat_without_a_sink_saves_the_same_trace(db):
    llm = StreamingLLM([text("<think>hm</think>yes")])
    response = await orchestrator(llm).chat(db.session(), ChatRequest(message="q"))
    assert response.answer == "yes"
    assert [i.text for i in response.trace] == ["hm"]


async def test_failure_deletes_the_conversation_it_created(db):
    events = await collect(StreamingLLM([RuntimeError("boom")]))
    assert [name for name, _ in events] == ["start", "error"]
    assert events[-1][1] == {"detail": "LLM request failed", "status": 502}
    assert db.conversations == {} and db.messages == []


@pytest.mark.parametrize(
    ("chunks", "answer"),
    [([text("partial "), None], "partial"), ([thought("hm"), None], module.STOPPED_ANSWER)],
)
async def test_disconnect_cancels_and_saves_the_partial_turn(db, chunks, answer):
    turn_stream = route.event_stream(
        orchestrator(StreamingLLM(chunks)), ChatRequest(message="q"), None
    )
    assert parse(await anext(turn_stream))[0] == "start"
    await anext(turn_stream)
    await turn_stream.aclose()
    await asyncio.gather(*route._turns, return_exceptions=True)

    user, assistant = db.messages
    assert (user.role, assistant.content, assistant.meta["stopped"]) == ("user", answer, True)


async def test_stop_during_a_tool_marks_it_stopped(db, monkeypatch):
    async def hang(*_, **__):
        await asyncio.sleep(60)

    monkeypatch.setattr(FakeRetrieval, "search", hang)
    turn = TurnRecorder(lambda *_: None)
    task = asyncio.create_task(
        orchestrator(StreamingLLM([search_call()])).chat(
            db.session(), ChatRequest(message="q"), None, turn
        )
    )
    await asyncio.sleep(0.05)
    turn.stopped = True
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    meta = db.messages[-1].meta
    assert (meta["trace"][0]["status"], meta["trace"][0]["error"]) == ("failed", "Stopped")
    assert meta["tool_executions"][0]["error"] == "Stopped"


async def test_keepalive_and_headers(db, monkeypatch):
    monkeypatch.setattr(route, "PING_SECONDS", 0.01)
    stream = route.event_stream(orchestrator(StreamingLLM([None])), ChatRequest(message="q"), None)
    await anext(stream)
    assert await anext(stream) == ": ping\n\n"
    await stream.aclose()
    await asyncio.gather(*route._turns, return_exceptions=True)

    response = await route.chat_stream(ChatRequest(message="q"), None)
    assert response.media_type == "text/event-stream"
    assert response.headers["x-accel-buffering"] == "no"
    assert response.headers["cache-control"] == "no-cache"


XML_CALL = (
    "<tool_call>\n<function=search_documentation>\n<parameter=query>\ntoken\n</parameter>\n"
    "</function>\n</tool_call>"
)


async def test_tool_call_written_as_text_runs_and_is_reset(db):
    llm = StreamingLLM([text("Looking. "), text(XML_CALL)], [text("15 min [1].")])
    events = await collect(llm)

    names = [name for name, _ in events]
    assert names.index("answer_reset") < names.index("tool_start")
    response = events[-1][1]["response"]
    assert response["answer"] == "15 min [1]."
    assert response["trace"][0]["text"] == "Looking."
    assert "<tool_call>" not in json.dumps(response)


async def test_forced_answer_markup_is_reset_then_retried(db, monkeypatch):
    monkeypatch.setattr(settings, "agent_max_iterations", 1)
    llm = StreamingLLM([search_call()], [text(XML_CALL)], [text("15 min [1].")])
    events = await collect(llm)

    assert [name for name, _ in events][-4:] == ["answer", "answer_reset", "answer", "done"]
    response = events[-1][1]["response"]
    assert response["answer"] == "15 min [1]."
    assert [i["type"] for i in response["trace"]] == ["tool"]


async def test_no_answer_twice_falls_back_to_the_sources(db, monkeypatch):
    monkeypatch.setattr(settings, "agent_max_iterations", 1)
    llm = StreamingLLM([search_call()], [text(XML_CALL)], [thought("hm")])
    response = (await collect(llm))[-1][1]["response"]

    assert response["answer"].startswith("I couldn't finish composing an answer.")
    assert "- `auth.md:1-3` [1]: `Tokens expire after 15 minutes.`" in response["answer"]
    assert "<tool_call>" not in db.messages[-1].content


async def test_repeated_search_is_not_run_again(db, monkeypatch):
    queries = []

    async def search(self, query, filters=None):
        queries.append(query)
        return [HIT]

    monkeypatch.setattr(FakeRetrieval, "search", search)
    again = XML_CALL.replace("\ntoken\n", "\n  TOKEN \n")
    llm = StreamingLLM([search_call()], [text(again)], [text("done")])
    response = (await collect(llm))[-1][1]["response"]

    assert queries == ["token"]
    assert [(e["status"]) for e in response["tool_executions"]] == ["completed", "completed"]
    assert response["trace"][-1]["summary"] == "duplicate query"


def test_both_markup_formats_parse_for_known_tools_only():
    tools = build_registry(None, FakeRetrieval(), None).definitions()
    expected = [("search_documentation", {"query": "token"})]
    hermes = (
        '<tool_call>{"name": "search_documentation", "arguments": {"query": "token"}}</tool_call>'
    )
    for markup in (XML_CALL, hermes):
        calls = parse_tool_calls(markup, tools)
        assert [(c["name"], c["args"]) for c in calls] == expected
        assert strip_tool_markup(f"Sure.\n{markup}") == "Sure."

    assert parse_tool_calls(XML_CALL.replace("search_documentation", "run_shell"), tools) == []
    quoted = f"Models emit `<tool_call>` like:\n```\n{XML_CALL}\n```"
    assert parse_tool_calls(quoted, tools) == []
    assert strip_tool_markup(quoted) == quoted


def two_turns(db):
    conversation = SimpleNamespace(id=uuid4(), title="t")
    db.conversations[conversation.id] = conversation
    rows = [("user", "u0"), ("assistant", "a0"), ("user", "u1"), ("assistant", "a1")]
    rows += [("user", "u2"), ("assistant", "a2")]
    db.messages += [SimpleNamespace(id=uuid4(), role=r, content=c, meta={}) for r, c in rows]
    return conversation.id


def retry_request(db, at=3):
    return ChatRequest(conversation_id=two_turns(db), retry_message_id=db.messages[at].id)


@pytest.mark.parametrize("live", [False, True])
async def test_retry_replaces_the_answer_in_place(db, live):
    seen = []

    class Recording(StreamingLLM):
        async def astream(self, messages):
            seen.extend(m.text for m in messages[1:])
            async for chunk in super().astream(messages):
                yield chunk

    request = retry_request(db)
    target = db.messages[3].id
    agent = orchestrator(Recording([text("new")]))
    if live:
        events = [parse(b) async for b in route.event_stream(agent, request, None)]
        assert events[0][1]["retry_message_id"] == str(target)
        response = events[-1][1]["response"]
    else:
        response = (await agent.chat(db.session(), request)).model_dump(mode="json")

    assert seen == ["u0", "a0", "u1"]
    assert response["message_id"] == str(target)
    assert response["metadata"]["context"]["history_messages_total"] == 2
    assert [m.content for m in db.messages] == ["u0", "a0", "u1", "new", "u2", "a2"]
    assert db.messages[3].id == target and db.deleted == [target]


@pytest.mark.parametrize(("chunk", "content"), [(thought("hm"), "a1"), (text("part"), "part")])
async def test_stopped_retry_only_replaces_with_text(db, chunk, content):
    stream = route.event_stream(orchestrator(StreamingLLM([chunk, None])), retry_request(db), None)
    await anext(stream)
    await anext(stream)
    await stream.aclose()
    await asyncio.gather(*route._turns, return_exceptions=True)

    assert len(db.messages) == 6 and db.messages[3].content == content
    assert db.messages[3].meta.get("stopped", False) is (content == "part")


async def test_failed_retry_leaves_the_original(db):
    stream = route.event_stream(
        orchestrator(StreamingLLM([RuntimeError("boom")])), retry_request(db), None
    )
    assert [parse(b)[0] async for b in stream] == ["start", "error"]
    assert db.messages[3].content == "a1" and len(db.conversations) == 1 and db.deleted == []


@pytest.mark.parametrize(("at", "error"), [(2, ValidationError), (None, NotFoundError)])
async def test_retry_rejects_user_and_unknown_messages(db, at, error):
    conversation_id = two_turns(db)
    message_id = uuid4() if at is None else db.messages[at].id
    request = ChatRequest(conversation_id=conversation_id, retry_message_id=message_id)
    with pytest.raises(error):
        await orchestrator(StreamingLLM()).chat(db.session(), request)


def test_message_is_optional_only_for_a_retry():
    ids = {"conversation_id": uuid4(), "retry_message_id": uuid4()}
    assert ChatRequest(message="", **ids).message is None
    for body in ({}, {"retry_message_id": uuid4()}):
        with pytest.raises(PydanticError):
            ChatRequest(**body)
