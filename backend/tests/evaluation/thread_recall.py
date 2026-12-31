"""Does the model still see a detail from early in a long chat? Old last-10 window vs memory.

Uses the real database, index, embedder and memory model; deletes its chat afterwards.
"""

import argparse
import asyncio
import json
import logging
from datetime import UTC, datetime
from pathlib import Path

from langchain_core.messages import HumanMessage, SystemMessage

from app.agents.background_models import get_background_models
from app.agents.context_usage import measure
from app.agents.llm import create_llm
from app.agents.memory import as_history, build_history, load_history
from app.agents.memory_update import update_memory
from app.db.repositories import ConversationRepository, MessageRepository
from app.db.session import SessionLocal
from app.retrieval import conversation_index

OUTPUT = Path(__file__).resolve().parents[2] / "data" / "eval"
OLD_WINDOW = 10
EXCHANGES = 30
ANSWER_MODEL = "openrouter:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"

# exchange number -> what the user says there
PLANTED = {
    0: "Hi, my name is Priya and I lead the Falcon team.",
    1: "The service we are redesigning is called ledger-api.",
    3: "Hard constraint: p99 latency must stay under 180ms.",
    4: "Our config lives in /etc/ledger/prod.yaml on every host.",
    6: "The monthly infra budget is capped at $4,200.",
    7: "We decided to use NATS JetStream instead of Kafka.",
    9: "The incident ticket behind this work is LED-4471.",
    10: "Retries must never exceed MAX_RETRIES=7.",
    12: "The data has to stay in the eu-central-2 region.",
    13: "The launch date is 2027-03-18.",
    15: "Peak load we measured is 12500 requests per second.",
    17: "The on-call owner for the rollout is Tomasz.",
}
PROBES = [
    ("Who am I and which team do I lead?", ["Priya", "Falcon"]),
    ("Which service are we redesigning and what is the latency limit?", ["ledger-api", "180ms"]),
    ("Where is the config file and what is the infra budget?", ["/etc/ledger/prod.yaml", "$4,200"]),
    ("Which message broker did we pick, and for which ticket?", ["JetStream", "LED-4471"]),
    ("What is the retry limit and which region holds the data?", ["MAX_RETRIES=7", "eu-central-2"]),
    ("When do we launch and what peak load must we handle?", ["2027-03-18", "12500"]),
]
TOPICS = [
    "idempotency keys",
    "schema migrations",
    "connection pooling",
    "structured logging",
    "canary releases",
    "backpressure",
    "cache invalidation",
    "health checks",
    "secret rotation",
    "load shedding",
]
FILLER = (
    "For {topic}, start from the failure you are trying to prevent and work backwards. Keep the "
    "first version small, make its behaviour visible on a dashboard, and write down who reacts "
    "when it misbehaves. Prefer a boring mechanism the whole team can debug at night over a clever "
    "one. Test the unhappy path on purpose: slow dependencies, duplicate deliveries, partial "
    "writes and restarts in the middle of work. Then decide what to automate and what to leave as "
    "a documented manual step, and revisit that choice after the first real incident. "
)


def exchange(n: int) -> tuple[str, str]:
    topic = TOPICS[n % len(TOPICS)]
    question = f"How should we approach {topic} here?"
    if fact := PLANTED.get(n):
        question = f"{fact} {question}"
    return question, f"Notes on {topic}, round {n // len(TOPICS) + 1}. " + FILLER.format(
        topic=topic
    ) * 2


class Failures(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.count = 0

    def emit(self, record: logging.LogRecord) -> None:
        self.count += record.getMessage() in ("memory_model_failed", "conversation_index_failed")


def assembled(messages, question: str) -> tuple[str, int]:
    """The text a model would get from the history, and its size."""
    size = measure(messages)
    return "\n".join(m.text for m in messages), size.memory + size.recalled + size.history


async def ask(spec: str, messages, question: str) -> str:
    provider, model = spec.split(":", 1)
    llm = await create_llm(provider, model)
    system = SystemMessage("Answer from the conversation shown. Quote exact values.")
    return (await llm.ainvoke([system, *messages, HumanMessage(question)])).text


async def evaluate(budget: int, answer: str | None) -> dict:
    failures = Failures()
    logging.getLogger("app.agents.memory_update").addHandler(failures)
    async with SessionLocal() as session:
        chat = await ConversationRepository(session).create(title="eval: thread recall")
        await session.commit()
        chat_id = chat.id
    try:
        for n in range(EXCHANGES):
            question, reply = exchange(n)
            async with SessionLocal() as session:
                await MessageRepository(session).add(chat_id, "user", question)
                await MessageRepository(session).add(chat_id, "assistant", reply)
                await session.commit()
            # as in the app: one background update after every answered turn
            await update_memory(chat_id, budget)
            print(f"\rexchange {n + 1}/{EXCHANGES}", end="", flush=True)
        print()
        async with SessionLocal() as session:
            rows, memory = await load_history(session, chat_id)

        probes = []
        for question, values in PROBES:
            history = await build_history(chat_id, question, rows, memory, budget)
            strategies = {"old": as_history(rows[-OLD_WINDOW:]), "new": history.messages}
            probe = {"question": question, "values": values}
            for name, messages in strategies.items():
                text, tokens = assembled(messages, question)
                probe[name] = {"found": [v for v in values if v in text], "tokens": tokens}
                if answer:
                    reply = await ask(answer, messages, question)
                    probe[name]["answered"] = [v for v in values if v in reply]
            probe["new"]["recalled"] = history.recalled
            probes.append(probe)

        stored = json.dumps(
            [memory.summary, memory.facts, memory.decisions, memory.open_items] if memory else [],
            ensure_ascii=False,
        )
        values = [v for _, wanted in PROBES for v in wanted]
        return {
            "date": datetime.now(UTC).isoformat(timespec="seconds"),
            "memory_model": (await get_background_models()).memory.model_dump(),
            "input_budget": budget,
            "messages": len(rows),
            "memory_version": memory.version if memory else 0,
            "background_failures": failures.count,
            "in_memory_alone": [v for v in values if v in stored],
            "planted": len(values),
            "facts": len(memory.facts) if memory else 0,
            "facts_chars": sum(len(f["text"]) for f in memory.facts) if memory else 0,
            "probes": probes,
        }
    finally:
        await conversation_index.delete_conversation(chat_id)
        async with SessionLocal() as session:
            repository = ConversationRepository(session)
            await repository.delete(await repository.get(chat_id))
            await session.commit()


def report(result: dict, answer: bool) -> None:
    columns = ["found", "tokens"] + (["answered"] if answer else [])
    head = "".join(f"{f'{s} {c}':>14}" for s in ("old", "new") for c in columns)
    print(f"{'probe':<52}{head}")
    totals = {s: dict.fromkeys(columns, 0) for s in ("old", "new")}
    for probe in result["probes"]:
        cells = ""
        for strategy, total in totals.items():
            for column in columns:
                value = probe[strategy][column]
                total[column] += value if column == "tokens" else len(value)
                shown = value if column == "tokens" else f"{len(value)}/{len(probe['values'])}"
                cells += f"{shown:>14}"
        print(f"{probe['question'][:50]:<52}{cells}")
    cells = "".join(
        f"{value // len(result['probes']) if c == 'tokens' else f'{value}/{result["planted"]}':>14}"
        for total in totals.values()
        for c, value in total.items()
    )
    print(f"{'TOTAL (tokens: average per turn)':<52}{cells}")
    print(
        f"memory v{result['memory_version']} holds {len(result['in_memory_alone'])}/"
        f"{result['planted']} values in {result['facts']} facts ({result['facts_chars']} chars); "
        f"background failures: {result['background_failures']}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Recall across a long chat: old window vs memory")
    parser.add_argument("--budget", type=int, default=8000, help="input token budget of the model")
    parser.add_argument(
        "--answer", nargs="?", const=ANSWER_MODEL, help="also ask provider:model the probes"
    )
    args = parser.parse_args()

    result = asyncio.run(evaluate(args.budget, args.answer))
    report(result, bool(args.answer))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    path = OUTPUT / "thread_recall.json"
    path.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
