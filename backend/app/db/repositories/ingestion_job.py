from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import IngestionJob, JobStatus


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

    async def requeue_stale(self, older_than_seconds: int) -> int:
        result = await self.session.execute(
            update(IngestionJob)
            .where(
                IngestionJob.status == JobStatus.RUNNING,
                IngestionJob.updated_at < func.now() - timedelta(seconds=older_than_seconds),
            )
            .values(status=JobStatus.QUEUED, stage=None)
        )
        return result.rowcount
