import asyncio
import hashlib
import re
import shutil
from functools import lru_cache
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import ConflictError, NotFoundError, PayloadTooLargeError, ValidationError
from app.core.logging import get_logger
from app.db.models import Document, IngestionJob
from app.db.models.enums import DocumentStatus, JobStatus, SourceType
from app.db.repositories import DocumentRepository, IngestionJobRepository
from app.ingestion.parsers.registry import extension_of, source_type_for
from app.ingestion.sources import (
    find_branch,
    parse_github_url,
    prefixes,
    resolve_default_branch,
    validate_branch,
)
from app.retrieval.vector_store import VectorStore, get_vector_store

log = get_logger(__name__)
MAX_FILENAME_LENGTH = 200
Registration = tuple[Document, IngestionJob | None, bool]


def sanitize_filename(filename: str) -> str:
    name = PurePosixPath(filename.replace("\\", "/")).name
    name = re.sub(r"[^\w.\- ]", "_", name).strip(" .")
    if not name:
        raise ValidationError("Invalid filename")
    suffix = PurePosixPath(name).suffix
    if len(name.encode()) > MAX_FILENAME_LENGTH:
        stem = name[: -len(suffix)] if suffix else name
        name = stem.encode()[: MAX_FILENAME_LENGTH - len(suffix)].decode(errors="ignore") + suffix
    return name


def _write_file(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def _upload_folder(document_id: UUID) -> Path:
    return Path(settings.upload_dir) / str(document_id)


class IngestionService:
    def __init__(self, store: VectorStore | None = None) -> None:
        self._store = store or get_vector_store()

    async def ingest_upload(
        self, session: AsyncSession, filename: str, content: bytes
    ) -> Registration:
        name = sanitize_filename(filename)
        if extension_of(name) not in settings.allowed_extensions:
            raise ValidationError(f"Unsupported file type: {extension_of(name) or 'none'}")
        if len(content) > settings.max_upload_mb * 1024 * 1024:
            raise PayloadTooLargeError(f"File exceeds {settings.max_upload_mb} MB")
        if not content:
            raise ValidationError("File is empty")

        document_id = uuid4()
        path = _upload_folder(document_id) / name
        return await self._register(
            session,
            content,
            path=path,
            id=document_id,
            name=name,
            source_type=source_type_for(name).value,
            source_ref=name,
            file_path=str(path),
            content_hash=hashlib.sha256(content).hexdigest(),
        )

    async def register_github(
        self, session: AsyncSession, url: str, branch: str | None
    ) -> Registration:
        repo = parse_github_url(url)
        tree, path = repo.branch, ""
        if branch:
            branch = await find_branch(repo, [validate_branch(branch)])
            if tree and tree.startswith(f"{branch}/"):
                path = tree[len(branch) + 1 :]
        elif tree:
            # branch names may contain slashes: the longest existing prefix is the branch
            branch = await find_branch(repo, prefixes(tree))
            path = tree[len(branch) + 1 :]
        else:
            branch = await resolve_default_branch(repo)
        key = f"github:{repo.url}@{branch}" + (f":{path}" if path else "")
        return await self._register(
            session,
            name=f"{repo.owner}/{repo.name}" + (f"/{path}" if path else ""),
            source_type=SourceType.GITHUB.value,
            source_ref=repo.url,
            content_hash=hashlib.sha256(key.encode()).hexdigest(),
            meta={"branch": branch, **({"path": path} if path else {})},
        )

    async def _register(
        self,
        session: AsyncSession,
        content: bytes | None = None,
        path: Path | None = None,
        **fields,
    ) -> Registration:
        documents, jobs = DocumentRepository(session), IngestionJobRepository(session)
        if existing := await documents.get_by_hash(fields["content_hash"]):
            if existing.status != DocumentStatus.FAILED:
                return existing, await jobs.latest_for_document(existing.id), True
            if content is not None:
                await asyncio.to_thread(_write_file, Path(existing.file_path), content)
            job = await self.reindex(session, existing.id)
            await session.refresh(existing)
            return existing, job, False
        try:
            document = await documents.create(status=DocumentStatus.PENDING.value, **fields)
            job = await jobs.create(document.id, settings.job_max_retries)
            if path:
                await asyncio.to_thread(_write_file, path, content)
            await session.commit()
        except IntegrityError:
            # lost a race with an identical registration
            await session.rollback()
            existing = await documents.get_by_hash(fields["content_hash"])
            if existing is None:
                raise
            return existing, await jobs.latest_for_document(existing.id), True
        except Exception:
            if path:
                shutil.rmtree(path.parent, ignore_errors=True)
            raise
        await session.refresh(document)
        await session.refresh(job)
        log.info("ingestion_queued", extra={"document_id": str(document.id), "job_id": str(job.id)})
        return document, job, False

    async def reindex(self, session: AsyncSession, document_id: UUID) -> IngestionJob:
        documents, jobs = DocumentRepository(session), IngestionJobRepository(session)
        document = await self._get_document(documents, document_id)
        latest = await jobs.latest_for_document(document_id)
        if latest and latest.status in {JobStatus.QUEUED, JobStatus.RUNNING}:
            raise ConflictError("Document is already queued or being ingested")
        job = await jobs.create(document_id, settings.job_max_retries)
        await documents.update(document, status=DocumentStatus.PENDING.value, error_message=None)
        await session.commit()
        await session.refresh(job)
        return job

    async def retry_job(self, session: AsyncSession, job_id: UUID) -> IngestionJob:
        documents, jobs = DocumentRepository(session), IngestionJobRepository(session)
        job = await jobs.get(job_id)
        if job is None:
            raise NotFoundError("Ingestion job not found")
        if job.status != JobStatus.FAILED:
            raise ConflictError("Only failed jobs can be retried")
        if job.retry_count >= job.max_retries:
            raise ConflictError("Retry limit reached")
        document = await self._get_document(documents, job.document_id)
        await jobs.update(
            job,
            status=JobStatus.QUEUED.value,
            stage=None,
            error_message=None,
            started_at=None,
            finished_at=None,
        )
        await documents.update(document, status=DocumentStatus.PENDING.value, error_message=None)
        await session.commit()
        await session.refresh(job)
        return job

    async def delete_document(self, session: AsyncSession, document_id: UUID) -> None:
        documents = DocumentRepository(session)
        document = await self._get_document(documents, document_id)
        # row first: a running ingestion sees it is gone and drops whatever it wrote
        await documents.delete(document)
        await session.commit()
        try:
            await self._store.delete_document(document_id)
        except Exception:
            log.exception("vectors_not_deleted", extra={"document_id": str(document_id)})
        await asyncio.to_thread(shutil.rmtree, _upload_folder(document_id), ignore_errors=True)

    async def _get_document(self, documents: DocumentRepository, document_id: UUID) -> Document:
        document = await documents.get(document_id)
        if document is None:
            raise NotFoundError("Document not found")
        return document


@lru_cache
def get_ingestion_service() -> IngestionService:
    return IngestionService()
