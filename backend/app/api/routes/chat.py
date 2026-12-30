import asyncio
import json
from collections.abc import AsyncIterator

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.agents.events import TurnRecorder
from app.agents.orchestrator import ChatOrchestrator
from app.api.dependencies import OrchestratorDep, SessionDep, UserIdDep
from app.core.exceptions import AppError
from app.core.logging import get_logger
from app.db.session import SessionLocal
from app.schemas.chat import ChatRequest, ChatResponse

router = APIRouter(tags=["chat"])
log = get_logger(__name__)
PING_SECONDS = 15
# a stopped turn outlives its request while it saves; asyncio alone only holds weak references
_turns: set[asyncio.Task] = set()


@router.post("/chat", response_model=ChatResponse)
async def chat(
    body: ChatRequest,
    session: SessionDep,
    orchestrator: OrchestratorDep,
    user_id: UserIdDep = None,
) -> ChatResponse:
    return await orchestrator.chat(session, body, user_id)


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def event_stream(
    orchestrator: ChatOrchestrator, body: ChatRequest, user_id: str | None
) -> AsyncIterator[str]:
    queue: asyncio.Queue[str | None] = asyncio.Queue()
    turn = TurnRecorder(lambda event, data: queue.put_nowait(sse(event, data)))

    async def run() -> None:
        try:
            # its own session: the turn may still be saving after the request is gone
            async with SessionLocal() as session:
                response = await orchestrator.chat(session, body, user_id, turn)
            turn.emit("done", {"response": response.model_dump(mode="json")})
        except AppError as exc:
            turn.emit("error", {"detail": exc.message, "status": exc.status_code})
        except Exception:
            log.exception("chat_stream_failed")
            turn.emit("error", {"detail": "Internal server error", "status": 500})
        finally:
            queue.put_nowait(None)

    task = asyncio.create_task(run())
    _turns.add(task)
    task.add_done_callback(_turns.discard)
    try:
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), PING_SECONDS)
            except TimeoutError:
                yield ": ping\n\n"
                continue
            if item is None:
                return
            yield item
    finally:
        # still running here means the client went away
        if not task.done() and not turn.committing:
            turn.stopped = True
            task.cancel()


@router.post("/chat/stream", response_class=StreamingResponse)
async def chat_stream(
    body: ChatRequest, orchestrator: OrchestratorDep, user_id: UserIdDep = None
) -> StreamingResponse:
    return StreamingResponse(
        event_stream(orchestrator, body, user_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
