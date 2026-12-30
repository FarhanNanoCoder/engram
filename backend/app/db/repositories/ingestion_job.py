from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Document, DocumentStatus, IngestionJob, JobStatus

ATTEMPTS_EXHAUSTED = "Worker stopped while processing (attempt limit reached)"


class IngestionJobRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(self, document_id: UUID, max_retries: int) -> IngestionJob:
        job = IngestionJob(
            document_id=document_id, max_retries=max_retries, status=JobStatus.QUEUED
        )
        self.session.add(job)
        await self.session.flush()
        return job

    async def get(self, job_id: UUID) -> IngestionJob | None:
        return await self.session.get(IngestionJob, job_id)

    async def list(self, status: str | None = None, limit: int = 100) -> list[IngestionJob]:
        query = select(IngestionJob).order_by(IngestionJob.created_at.desc()).limit(limit)
        if status:
            query = query.where(IngestionJob.status == status)
        return list(await self.session.scalars(query))

    async def latest_for_document(self, document_id: UUID) -> IngestionJob | None:
        return await self.session.scalar(
            select(IngestionJob)
            .where(IngestionJob.document_id == document_id)
            .order_by(IngestionJob.created_at.desc())
            .limit(1)
        )

    async def claim_next(self) -> IngestionJob | None:
        job = await self.session.scalar(
            select(IngestionJob)
            .where(IngestionJob.status == JobStatus.QUEUED)
            .order_by(IngestionJob.created_at)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if job is None:
            return None
        return await self.update(job, status=JobStatus.RUNNING, started_at=datetime.now(UTC))

    async def update(self, job: IngestionJob, **fields) -> IngestionJob:
        for name, value in fields.items():
            setattr(job, name, value)
        await self.session.flush()
        return job

    async def requeue(self, job_id: UUID) -> None:
        """Put an interrupted job back without counting an attempt."""
        job = await self.session.get(IngestionJob, job_id)
        if job is None or job.status != JobStatus.RUNNING:
            return
        job.status, job.stage, job.started_at = JobStatus.QUEUED, None, None
        document = await self.session.get(Document, job.document_id)
        document.status = DocumentStatus.PENDING
        await self.session.flush()

    async def requeue_stale(self, older_than_seconds: int) -> int:
        stale = await self.session.scalars(
            select(IngestionJob)
            .where(
                IngestionJob.status == JobStatus.RUNNING,
                IngestionJob.updated_at < func.now() - timedelta(seconds=older_than_seconds),
            )
            .with_for_update(skip_locked=True)
        )
        requeued = 0
        for job in stale.all():
            # a job that kills the worker never reaches _mark_failed, so count the attempt here
            job.retry_count += 1
            if job.retry_count < job.max_retries:
                job.status, job.stage = JobStatus.QUEUED, None
                requeued += 1
                continue
            job.status, job.error_message = JobStatus.FAILED, ATTEMPTS_EXHAUSTED
            job.finished_at = datetime.now(UTC)
            document = await self.session.get(Document, job.document_id)
            document.status, document.error_message = DocumentStatus.FAILED, ATTEMPTS_EXHAUSTED
        await self.session.flush()
        return requeued
