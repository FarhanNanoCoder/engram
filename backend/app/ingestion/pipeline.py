import asyncio
import hashlib
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from uuid import NAMESPACE_URL, UUID, uuid5

from app.core.config import settings
from app.core.exceptions import ValidationError
from app.core.logging import get_logger
from app.core.observability import timer
from app.core.text import strip_nul
from app.db.models import Document, IngestionJob
from app.db.models.enums import DocumentStatus, JobStage, JobStatus, SourceType
from app.db.repositories import ChunkRepository, DocumentRepository, IngestionJobRepository
from app.db.session import SessionLocal
from app.ingestion.chunkers.base import Chunk
from app.ingestion.chunkers.registry import chunk_document
from app.ingestion.embedding import Embedder, get_embedder
from app.ingestion.parsers.base import ParsedDocument, too_much_text
from app.ingestion.parsers.registry import parse, source_type_for
from app.ingestion.parsers.text import parse_text
from app.ingestion.sources import fetch_repository
from app.retrieval.vector_store import VectorPoint, VectorStore, get_vector_store

log = get_logger(__name__)
MAX_ERROR_LENGTH = 1000


@dataclass
class SourceFile:
    path: str
    content: bytes


def _extract(document: Document, files: list[SourceFile]) -> list[tuple[str, ParsedDocument]]:
    # repository files arrive already decoded, so none of them needs a binary parser
    is_repo = document.source_type == SourceType.GITHUB
    parser = (lambda _, data: parse_text(data)) if is_repo else parse
    parsed = [(f.path, parser(f.path, f.content)) for f in files]
    size = sum(len(section.text) for _, doc in parsed for section in doc.sections)
    if size > settings.max_extracted_chars:
        raise ValidationError(too_much_text())
    return parsed


def _chunk(parsed: list[tuple[str, ParsedDocument]]) -> list[Chunk]:
    chunks = [chunk for path, doc in parsed for chunk in chunk_document(doc, path)]
    for sequence, chunk in enumerate(chunks):
        chunk.sequence = sequence
    return chunks


def _point(document: Document, chunk: Chunk, vector: list[float]) -> VectorPoint:
    content_hash = hashlib.sha256(chunk.content.encode()).hexdigest()
    chunk_id = str(uuid5(NAMESPACE_URL, f"{document.id}:{chunk.sequence}:{content_hash}"))
    is_repo = document.source_type == SourceType.GITHUB
    return VectorPoint(
        id=chunk_id,
        vector=vector,
        payload={
            "chunk_id": chunk_id,
            "document_id": str(document.id),
            "repository_id": str(document.id) if is_repo else None,
            "document_name": document.name,
            "source_type": document.source_type,
            "content_kind": source_type_for(chunk.file_path).value,
            "file_path": chunk.file_path,
            "chunk_type": chunk.chunk_type,
            "content": chunk.content,
            "start_line": chunk.start_line,
            "end_line": chunk.end_line,
            "sequence": chunk.sequence,
            "content_hash": content_hash,
            "embedding_model": settings.embedding_model,
        },
    )


def _chunk_row(point: VectorPoint) -> dict:
    keys = ("sequence", "content_hash", "file_path", "start_line", "end_line", "chunk_type")
    return {"id": UUID(point.id), **{key: point.payload[key] for key in keys}}


class IngestionPipeline:
    def __init__(self, embedder: Embedder | None = None, store: VectorStore | None = None) -> None:
        self._embedder = embedder or get_embedder()
        self._store = store or get_vector_store()

    async def run(self, job_id: UUID) -> None:
        document_id = None
        try:
            async with SessionLocal() as session:
                jobs, documents = IngestionJobRepository(session), DocumentRepository(session)
                job = await jobs.get(job_id)
                if job is None:
                    return
                document_id = job.document_id
                document = await documents.get(document_id)
                await documents.update(
                    document, status=DocumentStatus.PROCESSING.value, error_message=None
                )
                await self._process(session, job, document)
        except Exception as exc:
            log.exception("ingestion_failed", extra={"job_id": str(job_id)})
            try:
                await self._mark_failed(job_id, document_id, str(exc) or type(exc).__name__)
            except Exception:
                log.exception("ingestion_failure_not_recorded", extra={"job_id": str(job_id)})

    async def _process(self, session, job: IngestionJob, document: Document) -> None:
        jobs = IngestionJobRepository(session)

        async def stage(name: JobStage) -> None:
            await jobs.update(job, stage=name.value)
            await session.commit()
            log.info(
                "ingestion_stage",
                extra={"job_id": str(job.id), "document_id": str(document.id), "stage": name.value},
            )

        with timer() as total:
            await stage(JobStage.EXTRACTING)
            files = await self._load(document)
            parsed = await asyncio.to_thread(_extract, document, files)

            await stage(JobStage.CHUNKING)
            chunks = await asyncio.to_thread(_chunk, parsed)
            if not chunks:
                raise ValidationError("No extractable text found")

            if len(chunks) > settings.max_chunks_per_document:
                raise ValidationError(
                    f"Document produced {len(chunks)} chunks; "
                    f"the limit is {settings.max_chunks_per_document}"
                )

            await stage(JobStage.EMBEDDING)
            await self._store.ensure_collection(strict=True)
            rows, ids = [], set()
            with timer() as embedding:
                # one batch at a time, so vectors never pile up in memory
                for start in range(0, len(chunks), settings.embedding_batch_size):
                    batch = chunks[start : start + settings.embedding_batch_size]
                    vectors = await self._embedder.embed_documents([c.content for c in batch])
                    points = [_point(document, c, v) for c, v in zip(batch, vectors, strict=True)]
                    await self._store.upsert(points)
                    rows.extend(_chunk_row(p) for p in points)
                    ids.update(p.id for p in points)
            log.info(
                "ingestion_embedded",
                extra={"job_id": str(job.id), "chunks": len(chunks), "latency_ms": embedding.ms},
            )

            await stage(JobStage.INDEXING)
            # prune only after every upsert, so a failed run never leaves it without vectors
            await self._store.delete_document(document.id, keep=ids)
            if not await DocumentRepository(session).exists(document.id):
                # deleted while we were writing its vectors
                await self._store.delete_document(document.id)
                return

            await stage(JobStage.FINALIZING)
            await ChunkRepository(session).replace_for_document(document.id, rows)
            now = datetime.now(UTC)
            await DocumentRepository(session).update(
                document,
                status=DocumentStatus.COMPLETED.value,
                chunk_count=len(rows),
                ingested_at=now,
                error_message=None,
            )
            await jobs.update(
                job, status=JobStatus.COMPLETED.value, finished_at=now, error_message=None
            )
            await session.commit()
        log.info("ingestion_completed", extra={"job_id": str(job.id), "latency_ms": total.ms})

    async def _load(self, document: Document) -> list[SourceFile]:
        if document.source_type == SourceType.GITHUB:
            meta = dict(document.meta)
            files, total = await fetch_repository(
                document.source_ref, meta["branch"], meta.get("path")
            )
            for key in ("truncated", "files_indexed", "files_total"):
                meta.pop(key, None)
            if total > len(files):
                meta |= {"truncated": True, "files_indexed": len(files), "files_total": total}
            document.meta = meta
            return [SourceFile(path, text.encode()) for path, text in files]
        content = await asyncio.to_thread(Path(document.file_path).read_bytes)
        return [SourceFile(document.name, content)]

    async def _mark_failed(self, job_id: UUID, document_id: UUID | None, error: str) -> None:
        error = strip_nul(error)[:MAX_ERROR_LENGTH]
        async with SessionLocal() as session:
            jobs, documents = IngestionJobRepository(session), DocumentRepository(session)
            job = await jobs.get(job_id)
            if job is None:
                # document was deleted mid-run: drop any vectors written for it
                if document_id:
                    await self._store.delete_document(document_id)
                return
            await jobs.update(
                job,
                status=JobStatus.FAILED.value,
                retry_count=job.retry_count + 1,
                error_message=error,
                finished_at=datetime.now(UTC),
            )
            document = await documents.get(job.document_id)
            await documents.update(
                document, status=DocumentStatus.FAILED.value, error_message=error
            )
            await session.commit()
            if document.ingested_at is None:
                # never indexed successfully, so any vectors written are a partial run
                await self._store.delete_document(document.id)
