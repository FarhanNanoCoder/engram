"""Background job: fold the messages that left the tail into the thread memory and the index."""

import asyncio
import json
import re
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field
from uuid import UUID

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage

from app.agents.background_models import get_background_models
from app.agents.llm import create_llm, ollama_chat
from app.agents.memory import CODE_CHECK, covered, fact_rank, tail_start
from app.agents.prompts import MEMORY_PROMPT, NO_THINK_SWITCH
from app.agents.think import strip_think
from app.core.config import settings
from app.core.logging import get_logger
from app.core.text import strip_nul
from app.core.tokens import count_tokens
from app.db.models import ConversationMemory, Message
from app.db.repositories import (
    ConversationMemoryRepository,
    ConversationRepository,
    MessageRepository,
)
from app.db.session import SessionLocal
from app.retrieval import conversation_index

log = get_logger(__name__)
# one model call folds at most this much; a longer backlog takes several calls
BATCH_TOKENS = 4000
MESSAGE_CHARS = 8000
SNIPPET_CHARS = 200
# limits on what the model may keep as a fact; small models copy advice from the answers
MAX_FACT_CHARS = 200
MAX_FACTS = 60
# step and list numbers, not values
SMALL_NUMBER = re.compile(r"\d{1,2}")
DECISION = re.compile(
    r"\b(decided?|decision|agreed?|confirm(ed)?|chose|chosen|picked|going with|settled on)\b", re.I
)
_tasks: set[asyncio.Task] = set()
# ponytail: a lock per chat for the life of the process; assumes a single API process
_locks: defaultdict[UUID, asyncio.Lock] = defaultdict(asyncio.Lock)

TOKEN_PATTERNS = [
    re.compile(pattern)
    for pattern in (
        r"`([^`\n]+)`",  # code spans
        r'"([^"\n]{2,120})"',
        r"“([^”\n]{2,120})”",
        r"(?<!\w)'([^'\n]{2,120})'(?!\w)",
        r"(https?://[^\s<>\"'`)\]]*[^\s<>\"'`)\].,;:!?])",
        r"(?<![\w.+-])([\w.+-]+@[\w-]+\.[\w.-]*\w)",
        r"(?<![\w/.:])((?:~|\.{1,2})?/[\w.@-]*\w(?:/[\w.@-]*\w)*)",  # absolute paths
        r"(?<![\w/.:@-])([\w.@-]+(?:/[\w.@-]+)*/[\w@-]+\.\w+)",  # relative file paths
        # anything with a digit: numbers, amounts, IDs, UUIDs, versions, dates, addresses
        r"(?<![\w.,:\-])([$€£]?-?(?:\w+[.,:\-])*\w*\d\w*(?:[.,:\-]\w+)*%?)",
    )
]
# only in what the user wrote: answers are full of library names and identifiers
USER_PATTERNS = [
    re.compile(pattern)
    for pattern in (
        r"\b(?:[Mm]y name is|[Cc]all me|I am called) ([A-Z][\w'-]*(?: [A-Z][\w'-]*)?)",
        r"\bI(?:'m|’m| am) ([A-Z][a-z'-]+(?: [A-Z][a-z'-]+)?),? "
        r"(?:from|at|with|on) (?=(?:the )?[A-Z])",
        r"\bI(?:'m|’m| am) [A-Z][a-z'-]+(?: [A-Z][a-z'-]+)?,? (?:from|at|with|on) "
        r"(?:the )?([A-Z][\w-]*)",
        r"\b(?:[Oo]ur|[Mm]y|[Tt]he) (?:service|team|project|product|app|repo|repository|cluster|"
        r"database|company) (?:is )?(?:called|named) [\"'`]?"
        r"([A-Z][\w-]*(?:\.[\w-]+)*|\w+(?:[-_.]\w+)+)",
        r"\b([A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+)\b",  # CamelCase
        r"\b([a-z][a-z0-9]*(?:[A-Z][a-z0-9]+)+)\b",  # camelCase
        r"\b([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)\b",  # snake_case
    )
]
LIST_MARKER = re.compile(r"^\s*\d{1,3}[.)]\s+", re.M)
CITATION = re.compile(r"\[\d+(?:\s*,\s*\d+)*\]")
FENCE = re.compile(r"```.*?```", re.S)


@dataclass
class Memory:
    summary: str = ""
    facts: list[dict] = field(default_factory=list)  # {"text", "source_message_id"}
    decisions: list[str] = field(default_factory=list)
    open: list[str] = field(default_factory=list)

    @property
    def text(self) -> str:
        facts = [fact["text"] for fact in self.facts]
        return "\n".join([self.summary, *facts, *self.decisions, *self.open])


def extract_tokens(text: str, from_user: bool = False) -> list[str]:
    """The exact values a summary must not lose."""
    text = CITATION.sub(" ", LIST_MARKER.sub("", text))
    patterns = TOKEN_PATTERNS + USER_PATTERNS if from_user else TOKEN_PATTERNS
    found = (m.group(1).strip() for p in patterns for m in p.finditer(text))
    return list(dict.fromkeys(token for token in found if token))


def _contains(haystack: str, token: str) -> bool:
    # "42" is not kept just because "1420" is there
    left = r"(?<!\w)" if token[0].isalnum() else ""
    right = r"(?!\w|\.\d)" if token[-1].isalnum() else ""
    return re.search(left + re.escape(token) + right, haystack) is not None


def _snippet(text: str, token: str) -> str:
    """The line holding the token, clipped around it when long."""
    at = text.find(token)
    start = text.rfind("\n", 0, at) + 1
    end = text.find("\n", at + len(token))
    line = text[start : len(text) if end < 0 else end]
    if len(line) > SNIPPET_CHARS:
        at -= start
        line = line[max(at - SNIPPET_CHARS // 2, 0) : at + len(token) + SNIPPET_CHARS // 2]
    return line.strip()


def keep_values(memory: Memory, messages: Sequence[Message]) -> None:
    """The code check: whatever the model dropped is appended as a fact, verbatim."""
    blob = memory.text
    for message in messages:
        # code in answers stays searchable in the index; what the user pasted is kept
        text = message.content if message.role == "user" else FENCE.sub(" ", message.content)
        for token in extract_tokens(text, message.role == "user"):
            if message.role != "user" and SMALL_NUMBER.fullmatch(token):
                continue
            if token not in text or _contains(blob, token):
                continue
            fact = f"{message.role}: {_snippet(text, token)}"
            memory.facts.append({"text": fact, "source_message_id": str(message.id)})
            blob += "\n" + fact


def _is_junk(text: str, role: str | None) -> bool:
    """Too long, or the assistant's own words with no value or decision in them."""
    if len(text) > MAX_FACT_CHARS:
        return True
    if role != "assistant" or DECISION.search(text):
        return False
    return all(SMALL_NUMBER.fullmatch(token) for token in extract_tokens(text))


def filter_facts(
    facts: Sequence[dict], roles: dict[str, str], protected: set[str] = frozenset()
) -> list[dict]:
    """Drop junk and repeats and cap the count. `protected` texts (the user's edits) always stay."""
    best: dict[str, tuple[tuple[int, int], dict]] = {}
    for index, fact in enumerate(facts):
        text = fact["text"]
        pinned = text in protected
        role = roles.get(fact["source_message_id"])
        if not pinned and not CODE_CHECK.match(text) and _is_junk(text, role):
            continue
        key = CODE_CHECK.sub("", text).casefold()
        key = " ".join(re.sub(r"[.,;:!?]+(?=\s|$)|[\"'`*]", "", key).split())
        rank = (3 if pinned else fact_rank(fact, roles), index)
        if key not in best or rank > best[key][0]:
            best[key] = (rank, fact)
    ranked = sorted(best.values(), key=lambda entry: entry[0], reverse=True)
    limit = max(MAX_FACTS, sum(rank[0] == 3 for rank, _ in ranked))
    return [fact for _, fact in sorted(ranked[:limit], key=lambda entry: entry[0][1])]


def parse_memory(raw: str, refs: dict[str, str]) -> Memory:
    """Lenient: think tags, code fences, prose around the object and trailing commas."""
    text = strip_think(raw)
    text = text[text.find("{") : text.rfind("}") + 1]
    try:
        data = json.loads(text, strict=False)
    except ValueError:
        data = json.loads(re.sub(r",(\s*[}\]])", r"\1", text), strict=False)

    def clean(value) -> str:
        return strip_nul(str(value or "")).strip()

    def items(key: str) -> list:
        value = data.get(key)
        return value if isinstance(value, list) else []

    facts = []
    for item in items("facts"):
        entry = item if isinstance(item, dict) else {"text": item}
        if fact := clean(entry.get("text")):
            ref = clean(entry.get("source")).strip("[] ")
            facts.append({"text": fact, "source_message_id": refs.get(ref)})
    memory = Memory(
        summary=clean(data.get("summary")),
        facts=facts,
        decisions=[text for item in items("decisions") if (text := clean(item))],
        open=[text for item in items("open") if (text := clean(item))],
    )
    if not memory.text.strip():
        raise ValueError("empty memory")
    return memory


def merge(
    current: Memory, produced: Memory, edited_by_user: bool, before: Memory | None = None
) -> Memory:
    """`before` is what the model started from: the user may have removed some of it since."""
    decisions = list(dict.fromkeys(current.decisions + produced.decisions))
    if edited_by_user:
        # the user's text stays as written; only what is new gets added
        before = before or Memory()
        known = {fact["text"] for fact in [*current.facts, *before.facts]}
        added_decisions = [d for d in produced.decisions if d not in before.decisions]
        return Memory(
            current.summary,
            current.facts + [f for f in produced.facts if f["text"] not in known],
            list(dict.fromkeys(current.decisions + added_decisions)),
            list(dict.fromkeys(current.open + [o for o in produced.open if o not in before.open])),
        )
    result = Memory(produced.summary or current.summary, [], decisions, produced.open)
    blob = "\n".join([result.summary, *(f["text"] for f in produced.facts), *decisions])
    sources = {fact["source_message_id"] for fact in produced.facts} - {None}
    texts = {fact["text"] for fact in produced.facts}
    # append-only: a fact goes only when a correction from the same message keeps all its values
    result.facts = [
        fact
        for fact in current.facts
        if fact["text"] not in texts
        and not (
            fact["source_message_id"] in sources
            and all(_contains(blob, token) for token in extract_tokens(fact["text"]))
        )
    ] + produced.facts
    return result


def _batches(messages: Sequence[Message]) -> list[list[Message]]:
    batches, size = [[]], 0
    for message in messages:
        tokens = count_tokens(message.content[:MESSAGE_CHARS])
        if batches[-1] and size + tokens > BATCH_TOKENS:
            batches.append([])
            size = 0
        batches[-1].append(message)
        size += tokens
    return batches


async def summarize_messages(
    llm,
    previous: Memory,
    messages: Sequence[Message],
    no_think: bool,
    roles: dict[str, str] | None = None,
) -> Memory:
    roles = roles or {str(m.id): m.role for m in messages}
    memory = previous
    for batch in _batches(messages):
        # short refs: small models mangle UUIDs
        ids = [f["source_message_id"] for f in memory.facts if f["source_message_id"]]
        ids = list(dict.fromkeys(ids + [str(m.id) for m in batch]))
        refs = {f"m{n}": message_id for n, message_id in enumerate(ids, start=1)}
        names = {message_id: ref for ref, message_id in refs.items()}
        before = {
            "summary": memory.summary,
            "facts": [
                {"text": f["text"], "source": names.get(f["source_message_id"])}
                for f in memory.facts
            ],
            "decisions": memory.decisions,
            "open": memory.open,
        }
        transcript = "\n\n".join(
            f"[{names[str(m.id)]}] {m.role}: {m.content[:MESSAGE_CHARS]}" for m in batch
        )
        content = (
            f"Previous memory:\n{json.dumps(before, ensure_ascii=False)}\n\n"
            f"New messages:\n{transcript}"
        )
        system = MEMORY_PROMPT + (f"\n{NO_THINK_SWITCH}" if no_think else "")
        reply = await llm.ainvoke([SystemMessage(system), HumanMessage(content)])
        produced = parse_memory(reply.text, refs)
        known = {f["text"] for f in memory.facts}
        # only the code check may write a role prefix: it exempts a fact from the filter
        produced.facts = filter_facts(
            [
                f if f["text"] in known else {**f, "text": CODE_CHECK.sub("", f["text"])}
                for f in produced.facts
            ],
            roles,
            known,
        )
        memory = merge(memory, produced, edited_by_user=False)
    return memory


class OllamaMemoryModel:
    def __init__(self, model: str) -> None:
        self.model = model

    async def ainvoke(self, messages: list[BaseMessage]) -> AIMessage:
        system, user = messages
        # the reply repeats the memory it was given and adds to it, so allow twice the input
        size = count_tokens(system.text + user.text)
        num_ctx = min(max(settings.memory_num_ctx, -(-size * 5 // 2 // 4096) * 4096), 32768)
        reply = await ollama_chat(
            self.model,
            [
                {"role": "system", "content": system.text},
                {"role": "user", "content": user.text},
            ],
            timeout=settings.llm_timeout_seconds,
            response_format="json",
            num_ctx=num_ctx,
            num_predict=num_ctx - size,
            temperature=0.1,
        )
        return AIMessage(reply)


def _snapshot(row: ConversationMemory | None) -> Memory:
    if row is None:
        return Memory()
    return Memory(row.summary, list(row.facts), list(row.decisions), list(row.open_items))


async def update_memory(conversation_id: UUID, input_tokens: int) -> None:
    async with _locks[conversation_id]:
        async with SessionLocal() as session:
            rows = await MessageRepository(session).list_for_conversation(conversation_id)
            row = await ConversationMemoryRepository(session).get(conversation_id)
        older = rows[: tail_start(rows, input_tokens)]
        done = covered(rows, row.covers_until_message_id if row else None)
        # empty when nothing left the tail, or a bigger tail now reaches past covers_until
        fresh = older[done:]
        if not fresh:
            return
        rebuild = bool(
            row
            and not row.edited_by_user
            and (row.version + 1) % settings.memory_rebuild_every == 0
        )
        source = older if rebuild else fresh
        try:
            # a rebuild indexes everything again, repairing earlier failures
            await conversation_index.index_messages(conversation_id, source)
        except Exception:
            log.warning("conversation_index_failed", exc_info=True)

        chosen = (await get_background_models()).memory
        roles = {str(m.id): m.role for m in rows}
        produced = None
        before = Memory() if rebuild else _snapshot(row)
        if chosen.model:
            try:
                llm = (
                    OllamaMemoryModel(chosen.model)
                    if chosen.provider == "ollama"
                    else await create_llm(chosen.provider, chosen.model)
                )
                produced = await summarize_messages(
                    llm, before, source, chosen.provider == "ollama", roles
                )
            except Exception as exc:
                log.warning("memory_model_failed", extra={"reason": repr(exc)[:200]})

        async with SessionLocal() as session:
            # skip if deleted meanwhile; the lock also serialises with PUT /memory
            if await ConversationRepository(session).get(conversation_id, lock=True) is None:
                return
            repository = ConversationMemoryRepository(session)
            row = await repository.get(conversation_id) or await repository.create(conversation_id)
            # merge into the row as it is now: the user may have edited it during the model call
            result = _snapshot(row)
            protected = {f["text"] for f in result.facts} if row.edited_by_user else set()
            # a rebuild cannot tell what a user who edited meanwhile had removed: drop it
            applied = produced is not None and not (rebuild and row.edited_by_user)
            if applied:
                result = merge(result, produced, row.edited_by_user, before)
                row.model = chosen.model
            known = len(result.facts)
            keep_values(result, fresh)
            result.facts = filter_facts(result.facts, roles, protected)
            row.summary, row.facts = result.summary, result.facts
            row.decisions, row.open_items = result.decisions, result.open
            # a failed model leaves the messages pending: sent verbatim, retried next turn.
            # With the model turned off, the code check and the index are all there is.
            done_with_fresh = applied or not chosen.model
            if done_with_fresh:
                row.covers_until_message_id = fresh[-1].id
            if done_with_fresh or len(result.facts) != known:
                row.version += 1
            await session.commit()


async def _run(conversation_id: UUID, input_tokens: int) -> None:
    try:
        await update_memory(conversation_id, input_tokens)
    except Exception:
        log.warning("memory_update_failed", exc_info=True)


def schedule_memory_update(conversation_id: UUID, input_tokens: int) -> None:
    task = asyncio.create_task(_run(conversation_id, input_tokens))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
