import asyncio
import logging
import os
import signal
from uuid import UUID

from app.core.config import settings
from app.core.logging import configure_logging, get_logger
from app.db.repositories import IngestionJobRepository
from app.db.session import SessionLocal, engine
from app.ingestion.pipeline import IngestionPipeline
from app.retrieval.vector_store import get_vector_store

log = get_logger(__name__)


async def _claim_job() -> UUID | None:
    async with SessionLocal() as session:
        jobs = IngestionJobRepository(session)
        if requeued := await jobs.requeue_stale(settings.job_stale_after_seconds):
            log.info("stale_jobs_requeued", extra={"count": requeued})
        job = await jobs.claim_next()
        job_id = job.id if job else None
        await session.commit()
        return job_id


async def _idle(stop: asyncio.Event) -> None:
    try:
        await asyncio.wait_for(stop.wait(), settings.worker_poll_interval_seconds)
    except TimeoutError:
        pass


async def _requeue(job_id: UUID) -> None:
    async with SessionLocal() as session:
        await IngestionJobRepository(session).requeue(job_id)
        await session.commit()


async def _run_job(pipeline: IngestionPipeline, job_id: UUID, stop: asyncio.Event) -> bool:
    """Run one job; returns False if shutdown interrupted it."""
    job = asyncio.create_task(pipeline.run(job_id))
    stopping = asyncio.create_task(stop.wait())
    await asyncio.wait({job, stopping}, return_when=asyncio.FIRST_COMPLETED)
    stopping.cancel()
    if job.done():
        job.result()
        return True
    job.cancel()
    await asyncio.wait({job})
    await _requeue(job_id)
    log.info("job_requeued_on_shutdown", extra={"job_id": str(job_id)})
    return False


async def run_worker(stop: asyncio.Event) -> bool:
    """Returns False if a job was interrupted."""
    pipeline = IngestionPipeline()
    collection_ready = False
    while not stop.is_set():
        try:
            if not collection_ready:
                await get_vector_store().ensure_collection()
                collection_ready = True
            if job_id := await _claim_job():
                if not await _run_job(pipeline, job_id, stop):
                    return False
                continue
        except Exception:
            log.exception("worker_iteration_failed")
        await _idle(stop)
    return True


async def main() -> None:
    configure_logging()
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, stop.set)
    log.info("worker_started")
    finished = True
    try:
        finished = await run_worker(stop)
    finally:
        await engine.dispose()
        log.info("worker_stopped")
    if not finished:
        # a parser thread cannot be cancelled and would otherwise delay the exit
        logging.shutdown()
        os._exit(0)


if __name__ == "__main__":
    asyncio.run(main())
