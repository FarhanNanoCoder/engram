import asyncio
import re
from uuid import UUID

import httpx

from app.core.config import settings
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
    prompt = PROMPT.format(question=question[:1000], answer=answer[:300])
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            f"{settings.ollama_base_url.rstrip('/')}/api/chat",
            json={
                "model": settings.title_model,
                "messages": [{"role": "user", "content": prompt}],
                "stream": False,
                "think": False,
                "keep_alive": "30s",
                "options": {"num_ctx": 1024, "num_predict": 24, "temperature": 0.2},
            },
        )
        response.raise_for_status()
        return clean_title(response.json()["message"]["content"])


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
    """Best effort: the truncated question stays as the title if the local model is unavailable."""
    if not settings.title_model:
        return
    task = asyncio.create_task(_retitle(conversation_id, question, answer, placeholder))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
