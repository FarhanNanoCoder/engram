import asyncio
import re
from uuid import UUID

from app.agents.background_models import get_background_models
from app.agents.llm import create_llm, ollama_chat
from app.core.logging import get_logger
from app.db.repositories import ConversationRepository
from app.db.session import SessionLocal

log = get_logger(__name__)

MAX_TITLE = 60
PROMPT = (
    "Name this chat in 3 to 6 words, like a heading. Describe the topic of the question; "
    "do not copy sentences. Reply with the title only.\n\n"
    "Example question: how do refunds flow between the payment and order services?\n"
    "Example title: Refund Flow Between Services\n\n"
    "Question: {question}\n"
    "Context from the answer: {answer}\n"
    "Title:"
)
_tasks: set[asyncio.Task] = set()


def clean_title(raw: str) -> str:
    raw = re.sub(r"<think>.*?</think>", "", raw, flags=re.S)
    line = next((part for part in raw.splitlines() if part.strip()), "")
    line = re.sub(r"^(title\s*:\s*)", "", line.strip(), flags=re.I)
    line = line.strip(" \"'`*#").rstrip(".:;!")
    return line[:MAX_TITLE].strip()


async def generate_title(question: str, answer: str) -> str:
    chosen = (await get_background_models()).title
    if not chosen.model:
        return ""
    prompt = PROMPT.format(question=question[:1000], answer=answer[:300])
    if chosen.provider == "openrouter":
        llm = await create_llm(chosen.provider, chosen.model)
        return clean_title((await llm.ainvoke(prompt)).text)
    reply = await ollama_chat(
        chosen.model,
        [{"role": "user", "content": prompt}],
        timeout=30,
        num_ctx=1024,
        num_predict=24,
        temperature=0.2,
    )
    return clean_title(reply)


async def _retitle(conversation_id: UUID, question: str, answer: str, placeholder: str) -> None:
    try:
        title = await generate_title(question, answer)
    except Exception as exc:
        log.info("title_generation_skipped", extra={"reason": type(exc).__name__})
        return
    if not title:
        return
    async with SessionLocal() as session:
        conversation = await ConversationRepository(session).get(conversation_id)
        # only replace the placeholder, never a title set some other way meanwhile
        if conversation is not None and conversation.title == placeholder:
            conversation.title = title
            await session.commit()


def schedule_title(conversation_id: UUID, question: str, answer: str, placeholder: str) -> None:
    """Best effort: the truncated question stays as the title if the model is unavailable."""
    task = asyncio.create_task(_retitle(conversation_id, question, answer, placeholder))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
