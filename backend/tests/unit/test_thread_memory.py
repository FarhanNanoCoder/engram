import json
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from langchain_core.messages import AIMessage, SystemMessage
from pydantic import ValidationError as SchemaError

from app.agents import memory, memory_update
from app.agents.context_usage import measure
from app.agents.memory_update import (
    Memory,
    extract_tokens,
    keep_values,
    merge,
    parse_memory,
)
from app.core.config import settings
from app.core.exceptions import ValidationError
from app.schemas.settings import BackgroundModel, BackgroundModels


def message(content, role="user"):
    return SimpleNamespace(
        id=uuid4(), role=role, content=content, created_at=datetime(2026, 1, 2, tzinfo=UTC)
    )


def stored(**values):
    row = {
        "summary": "",
        "facts": [],
        "decisions": [],
        "open_items": [],
        "covers_until_message_id": None,
        "version": 1,
        "model": "",
        "edited_by_user": False,
    }
    return SimpleNamespace(**row | values)


def test_tail_is_the_newest_whole_messages_that_fit(monkeypatch):
    monkeypatch.setattr(settings, "history_tail_ratio", 0.5)
    rows = [message("one two three four five") for _ in range(6)]

    assert memory.tail_start(rows, 30) == 3  # 15 tokens: three of five
    assert memory.tail_start(rows, 0) == 4  # the last exchange always stays
    assert memory.tail_start(rows, 10_000) == 0
    monkeypatch.setattr(settings, "memory_window_messages", 4)
    assert memory.tail_start(rows, 10_000) == 2
    assert memory.tail_start([], 100) == 0


VALUES = [
    "ORD-77812",
    "3f2b9c1e-8a4d-4e2b-9f6a-1c2d3e4f5a6b",
    "/etc/engram/app.yaml",
    "src/auth/token.py",
    "https://api.example.com/v2/pay?x=1",
    "ops@example.com",
    "MAX_RETRY_LIMIT",
    "blue green rollout",
    "v4.12.7",
    "$4,500",
    "250ms",
]


def test_code_check_extracts_and_appends_what_the_model_dropped():
    text = (
        "1. Order ORD-77812, trace 3f2b9c1e-8a4d-4e2b-9f6a-1c2d3e4f5a6b.\n"
        "2. Config is /etc/engram/app.yaml and src/auth/token.py, see "
        "https://api.example.com/v2/pay?x=1.\n"
        'Mail ops@example.com, keep `MAX_RETRY_LIMIT`, use "blue green rollout" on v4.12.7.\n'
        "Budget $4,500 and latency under 250ms [1]."
    )
    assert set(VALUES) <= set(extract_tokens(text))
    assert "2" not in extract_tokens(text)  # list markers and citations are not values

    result = Memory(summary="Order ORD-77812 is late.")
    keep_values(result, [source := message(text)])

    assert all(value in result.text for value in VALUES)
    assert {f["source_message_id"] for f in result.facts} == {str(source.id)}
    before = list(result.facts)
    keep_values(result, [source])
    assert result.facts == before


def test_code_check_does_not_take_part_of_a_longer_number_as_kept():
    result = Memory(summary="1420 users")
    keep_values(result, [message("there are 42 shards")])
    assert [f["text"] for f in result.facts] == ["user: there are 42 shards"]


def test_lenient_parsing():
    raw = (
        '<think>hm {x}</think>Sure!\n```json\n{"summary": "s", "facts": '
        '[{"text": "port 8080", "source": "[m1]"}, "bare",], "decisions": ["d"], "open": [],}\n```'
    )
    parsed = parse_memory(raw, {"m1": "id-1"})

    assert parsed.summary == "s"
    assert parsed.facts == [
        {"text": "port 8080", "source_message_id": "id-1"},
        {"text": "bare", "source_message_id": None},
    ]
    assert parsed.decisions == ["d"]
    for broken in ("no json here", "{}", '{"summary": '):
        with pytest.raises(ValueError):
            parse_memory(broken, {})


def fact(text, source="a"):
    return {"text": text, "source_message_id": source}


def test_facts_are_append_only():
    current = Memory("old", [fact("port is 8080"), fact("name is Ada", "b")], ["use kafka"], ["q"])
    produced = Memory("new", [fact("the port is 9090")], [], [])

    merged = merge(current, produced, edited_by_user=False)

    # 8080 is not in the correction, so the old fact stays
    assert [f["text"] for f in merged.facts] == [
        "port is 8080",
        "name is Ada",
        "the port is 9090",
    ]
    assert (merged.summary, merged.decisions, merged.open) == ("new", ["use kafka"], [])
    corrected = merge(current, Memory("", [fact("HTTP port is 8080")]), edited_by_user=False)
    assert [f["text"] for f in corrected.facts] == ["name is Ada", "HTTP port is 8080"]


def test_user_edits_survive_and_new_facts_are_added():
    mine = Memory("my summary", [fact("my fact")], ["mine"], ["todo"])
    produced = Memory("model summary", [fact("my fact"), fact("new fact")], ["theirs"], [])

    merged = merge(mine, produced, edited_by_user=True)

    assert merged.summary == "my summary"
    assert [f["text"] for f in merged.facts] == ["my fact", "new fact"]
    assert (merged.decisions, merged.open) == (["mine", "theirs"], ["todo"])


class Database:
    """Just enough of the session and repositories for one update."""

    def __init__(self, rows, row=None):
        self.rows, self.row, self.indexed = rows, row, []

    def install(self, monkeypatch, llm):
        db = self

        class Session:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_):
                pass

            async def commit(self):
                pass

        class Repository:
            def __init__(self, _):
                pass

        class Messages(Repository):
            async def list_for_conversation(self, _):
                return db.rows

        class Conversations(Repository):
            async def get(self, _, lock=False):
                return object()

        class Memories(Repository):
            async def get(self, _):
                return db.row

            async def create(self, _):
                db.row = stored(version=0)
                return db.row

        async def index(_, messages):
            db.indexed.extend(messages)

        async def chosen():
            model = BackgroundModel(provider="ollama", model="small")
            return BackgroundModels(title=model, memory=model)

        async def create_llm(*_):
            return llm

        for name, value in (
            ("SessionLocal", Session),
            ("MessageRepository", Messages),
            ("ConversationRepository", Conversations),
            ("ConversationMemoryRepository", Memories),
            ("get_background_models", chosen),
            ("create_llm", create_llm),
            ("OllamaMemoryModel", lambda _: llm),
        ):
            monkeypatch.setattr(memory_update, name, value)
        monkeypatch.setattr(memory_update.conversation_index, "index_messages", index)


class Model:
    def __init__(self, reply=None):
        self.reply, self.prompts = reply, []

    async def ainvoke(self, messages):
        self.prompts.append(messages)
        if self.reply is None:
            raise ConnectionError("model is down")
        return AIMessage(self.reply)


async def test_update_folds_only_what_left_the_tail(monkeypatch):
    rows = [message(f"ticket T-{n}") for n in range(5)]
    llm = Model(json.dumps({"summary": "tickets", "facts": [{"text": "T-0", "source": "m1"}]}))
    db = Database(rows)
    db.install(monkeypatch, llm)

    await memory_update.update_memory(uuid4(), 0)

    assert db.indexed == rows[:3]
    assert db.row.covers_until_message_id == rows[2].id
    assert (db.row.version, db.row.model, db.row.summary) == (1, "small", "tickets")
    assert [f["source_message_id"] for f in db.row.facts] == [str(r.id) for r in rows[:3]]
    assert llm.prompts[0][0].text.endswith("/no_think")

    await memory_update.update_memory(uuid4(), 0)  # nothing new left the tail
    assert db.row.version == 1


async def test_a_failing_model_keeps_the_values_and_leaves_messages_pending(monkeypatch):
    rows = [message("seed"), message("card limit 9000"), message("a"), message("b")]
    db = Database(
        rows, stored(summary="old", facts=[fact("kept")], covers_until_message_id=rows[0].id)
    )
    db.install(monkeypatch, Model())

    await memory_update.update_memory(uuid4(), 0)

    assert db.row.summary == "old"
    assert [f["text"] for f in db.row.facts] == ["kept", "user: card limit 9000"]
    assert (db.row.version, db.row.covers_until_message_id) == (2, rows[0].id)
    assert db.indexed == [rows[1]]

    await memory_update.update_memory(uuid4(), 0)  # the next turn retries them
    assert (db.row.version, db.row.covers_until_message_id) == (2, rows[0].id)
    assert len(db.row.facts) == 2
    db.install(monkeypatch, Model('{"summary": "back"}'))
    await memory_update.update_memory(uuid4(), 0)
    assert (db.row.summary, db.row.covers_until_message_id) == ("back", rows[1].id)


async def test_every_fifth_version_is_rebuilt_from_all_older_messages(monkeypatch):
    rows = [message("first"), message("second"), message("a"), message("b")]
    db = Database(rows, stored(summary="drifted", version=4, covers_until_message_id=rows[0].id))
    db.install(monkeypatch, llm := Model('{"summary": "rebuilt"}'))

    await memory_update.update_memory(uuid4(), 0)

    assert db.indexed == rows[:2]
    assert "drifted" not in llm.prompts[0][1].text and "first" in llm.prompts[0][1].text
    assert (db.row.summary, db.row.version) == ("rebuilt", 5)


async def test_prompt_order_and_context_categories(monkeypatch):
    monkeypatch.setattr(settings, "history_tail_ratio", 0.04)
    rows = [message("old detail"), message("old reply", "assistant")]
    rows += [message("recent question"), message("recent reply", "assistant")]
    asked = {}

    async def search(conversation_id, query, limit, exclude_ids):
        asked.update(query=query, exclude=exclude_ids)
        return [(rows[0].id, 0.9)]

    monkeypatch.setattr(memory.conversation_index, "search", search)
    row = stored(summary="S", facts=[fact("F")], version=3, covers_until_message_id=rows[1].id)

    history = await memory.build_history(uuid4(), "now?", rows, row, 100)

    block, recalled, *tail = history.messages
    assert "Summary: S" in block.text and "- F" in block.text
    assert "user, 2026-01-02" in recalled.text and "> old detail" in recalled.text
    assert [m.text for m in tail] == ["recent question", "recent reply"]
    assert asked == {"query": "now?", "exclude": [rows[2].id, rows[3].id]}
    assert (history.included, history.total, history.memory_version, history.recalled) == (
        2,
        4,
        3,
        1,
    )
    breakdown = measure([SystemMessage("rules"), *history.messages])
    assert breakdown.memory and breakdown.recalled and breakdown.system == 1


async def test_recall_failure_is_silent_and_retry_ignores_newer_memory(monkeypatch):
    async def search(*_, **__):
        raise ConnectionError

    monkeypatch.setattr(memory.conversation_index, "search", search)
    rows = [message(str(n)) for n in range(6)]
    row = stored(summary="knows everything", covers_until_message_id=rows[5].id)

    history = await memory.build_history(uuid4(), "q", rows[:4], row, 0, later=rows[4:])

    assert [m.text for m in history.messages] == ["2", "3"]
    assert history.memory_version is None


def test_junk_facts_are_filtered_and_the_count_capped(monkeypatch):
    roles = {"u": "user", "a": "assistant"}
    facts = [
        fact("budget is $4,200", "u"),
        fact("Step 3: keep the change small and visible", "a"),
        fact("We decided on NATS", "a"),
        fact("the timeout is 250ms", "a"),
        fact("x" * 201, "u"),
        fact("user: " + "y" * 220, "u"),  # the code check's verbatim line
        fact("Budget is $4,200.", "u"),
    ]

    kept = [f["text"] for f in memory_update.filter_facts(facts, roles)]

    assert kept == [
        "We decided on NATS",
        "the timeout is 250ms",
        "user: " + "y" * 220,
        "Budget is $4,200.",
    ]
    monkeypatch.setattr(memory_update, "MAX_FACTS", 2)
    kept = [f["text"] for f in memory_update.filter_facts(facts, roles)]
    assert kept == ["user: " + "y" * 220, "Budget is $4,200."]
    # what the user edited is never dropped
    mine = [fact("z" * 300, None), fact("a", None), fact("b", None)]
    assert memory_update.filter_facts(mine, roles, {f["text"] for f in mine}) == mine

    result = Memory()
    keep_values(result, [message("Step 3: keep the change small.", "assistant")])
    assert result.facts == []


async def test_model_facts_cannot_pose_as_code_checked():
    source = message("do it slowly", "assistant")
    llm = Model('{"summary": "s", "facts": [{"text": "assistant: go slowly", "source": "m1"}]}')

    result = await memory_update.summarize_messages(llm, Memory(), [source], False)

    assert result.facts == []


def test_memory_block_drops_assistant_then_longest_then_oldest_facts():
    roles = {"u": "user", "a": "assistant"}
    row = stored(
        facts=[
            fact("old short", "u"),
            fact("advice", "a"),
            fact("a much longer statement " * 3, "u"),
            fact("new short", "u"),
        ]
    )

    def kept(max_tokens):
        block = memory.render_memory(row, max_tokens, roles)
        return [f["text"] for f in row.facts if f"- {f['text']}\n" in block + "\n"]

    full = sum(memory.count_tokens(f"- {f['text']}") for f in row.facts)
    assert len(kept(1000)) == 4
    assert kept(full - 1) == ["old short", row.facts[2]["text"], "new short"]
    assert kept(8) == ["old short", "new short"]
    assert kept(4) == ["new short"]


def test_memory_block_leaves_out_the_oldest_of_equal_facts_when_too_big():
    row = stored(facts=[fact(f"fact number {n:02}") for n in range(50)])
    block = memory.render_memory(row, 30)
    assert "fact number 49" in block and "fact number 00" not in block
    assert "some facts omitted" in block


async def test_background_model_settings_are_validated(monkeypatch):
    from app.api.routes import settings as routes

    with pytest.raises(SchemaError):
        BackgroundModel(provider="azure", model="x")

    async def no_key(_):
        return SimpleNamespace(api_key="")

    monkeypatch.setattr(routes, "get_provider", no_key)
    body = BackgroundModels(
        title=BackgroundModel(provider="ollama", model="a"),
        memory=BackgroundModel(provider="openrouter", model="b/c"),
    )
    with pytest.raises(ValidationError, match="OpenRouter API key"):
        await routes.save_background_models(body, None)


async def test_an_edit_made_during_the_model_call_is_kept(monkeypatch):
    rows = [message("seed"), message("new thing"), message("a"), message("b")]
    db = Database(
        rows,
        stored(summary="old", facts=[fact("removed")], covers_until_message_id=rows[0].id),
    )

    class EditingModel(Model):
        async def ainvoke(self, messages):
            db.row.summary, db.row.facts, db.row.edited_by_user = "mine", [], True
            db.row.version += 1
            return await super().ainvoke(messages)

    reply = '{"summary": "model", "facts": [{"text": "removed"}, {"text": "added"}]}'
    db.install(monkeypatch, EditingModel(reply))

    await memory_update.update_memory(uuid4(), 0)

    assert (db.row.summary, db.row.version) == ("mine", 3)
    assert [f["text"] for f in db.row.facts] == ["added"]


async def test_saving_a_stale_version_is_a_conflict(monkeypatch):
    from app.api.routes import conversations as routes
    from app.core.exceptions import ConflictError
    from app.schemas.conversations import MemoryUpdate

    class Repository:
        def __init__(self, _):
            pass

        async def get(self, *_, **__):
            return stored(version=4)

    monkeypatch.setattr(routes, "ConversationRepository", Repository)
    monkeypatch.setattr(routes, "ConversationMemoryRepository", Repository)
    body = MemoryUpdate(summary="", facts=[], decisions=[], open=[], version=3)

    with pytest.raises(ConflictError, match="Memory changed while you were editing"):
        await routes.save_memory(uuid4(), body, None)


def test_stored_memory_serialises_cleanly():
    from app.api.routes.conversations import _memory_out

    row = stored(
        facts=[fact("x" * 5000, str(uuid4())), fact("y", None)],
        updated_at=datetime(2026, 1, 2, tzinfo=UTC),
    )
    assert "source_message_id" in _memory_out(row).model_dump_json(warnings="error")


async def test_messages_not_yet_in_memory_are_sent_verbatim(monkeypatch):
    searched = []

    async def search(conversation_id, query, limit, exclude_ids):
        searched.append(exclude_ids)
        return []

    monkeypatch.setattr(memory.conversation_index, "search", search)
    rows = [message(str(n)) for n in range(8)]
    row = stored(summary="S", covers_until_message_id=rows[2].id)

    history = await memory.build_history(uuid4(), "q", rows, row, 0)

    block, *verbatim = history.messages
    assert [m.text for m in verbatim] == ["3", "4", "5", "6", "7"]
    assert history.included == 5
    assert searched == [[r.id for r in rows[3:]]]
    # no memory yet: everything goes, and fit() trims it if it has to
    history = await memory.build_history(uuid4(), "q", rows, None, 0)
    assert history.included == 8 and len(searched) == 1


def test_names_the_model_dropped_are_kept():
    result = Memory(summary="greetings")
    text = (
        "My name is Priya and I'm Priya from Atlas. Our service is called ledger-api. "
        "PaymentRouter reads retry_budget."
    )
    keep_values(result, [message(text)])
    for value in ("Priya", "Atlas", "ledger-api", "PaymentRouter", "retry_budget"):
        assert value in result.text
    for junk in ("I'm not sure", "I am Looking at it", "call me later", "The team is called in"):
        assert extract_tokens(junk, from_user=True) == [], junk
    assert extract_tokens("PaymentRouter wraps JavaScript") == []


async def test_local_memory_model_uses_a_small_context(monkeypatch):
    seen = {}

    async def chat(model, messages, timeout, response_format="", **options):
        seen.update(options, format=response_format)
        return "{}"

    monkeypatch.setattr(memory_update, "ollama_chat", chat)
    llm = memory_update.OllamaMemoryModel("small")
    await llm.ainvoke([SystemMessage("rules"), SystemMessage("hello")])
    assert (seen["num_ctx"], seen["format"]) == (settings.memory_num_ctx, "json")
    await llm.ainvoke([SystemMessage("rules"), SystemMessage("word " * 6000)])
    assert seen["num_ctx"] == 16384


async def test_pending_messages_are_capped_to_the_newest(monkeypatch):
    async def search(*_, **__):
        return []

    monkeypatch.setattr(memory.conversation_index, "search", search)
    monkeypatch.setattr(settings, "memory_window_messages", 4)
    rows = [message(str(n)) for n in range(12)]

    history = await memory.build_history(uuid4(), "q", rows, None, 0)

    # the tail of two, plus the newest four that left it
    assert [m.text for m in history.messages] == ["6", "7", "8", "9", "10", "11"]
