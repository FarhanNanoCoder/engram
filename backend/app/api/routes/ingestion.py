from uuid import UUID

from fastapi import APIRouter, status

from app.api.dependencies import IngestionDep, SessionDep
from app.core.exceptions import NotFoundError
from app.db.models import JobStatus
from app.db.repositories import IngestionJobRepository
from app.schemas.ingestion import JobOut

router = APIRouter(prefix="/ingestion", tags=["ingestion"])


@router.get("", response_model=list[JobOut])
async def list_jobs(session: SessionDep, status: JobStatus | None = None):
    return await IngestionJobRepository(session).list(status)


@router.get("/{job_id}", response_model=JobOut)
async def get_job(job_id: UUID, session: SessionDep):
    job = await IngestionJobRepository(session).get(job_id)
    if job is None:
        raise NotFoundError("Job not found")
    return job


@router.post("/{job_id}/retry", status_code=status.HTTP_202_ACCEPTED, response_model=JobOut)
async def retry_job(job_id: UUID, session: SessionDep, ingestion: IngestionDep):
    return await ingestion.retry_job(session, job_id)
