from uuid import UUID

from fastapi import APIRouter, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import IngestionDep, SessionDep
from app.core.config import settings
from app.core.exceptions import NotFoundError
from app.db.models import Document, DocumentStatus, IngestionJob, SourceType
from app.db.repositories import DocumentRepository, IngestionJobRepository
from app.schemas.documents import DocumentOut, GithubRequest, UploadResponse
from app.schemas.ingestion import JobOut

router = APIRouter(prefix="/documents", tags=["documents"])


async def _to_out(session: AsyncSession, document: Document) -> DocumentOut:
    out = DocumentOut.model_validate(document)
    job = await IngestionJobRepository(session).latest_for_document(document.id)
    out.latest_job = JobOut.model_validate(job) if job else None
    return out


async def _upload_response(
    session: AsyncSession,
    response: Response,
    result: tuple[Document, IngestionJob | None, bool],
) -> UploadResponse:
    document, job, duplicate = result
    if duplicate:
        response.status_code = status.HTTP_200_OK
    return UploadResponse(
        document=await _to_out(session, document),
        job=JobOut.model_validate(job) if job else None,
        duplicate=duplicate,
    )


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=UploadResponse)
async def upload_document(
    file: UploadFile, response: Response, session: SessionDep, ingestion: IngestionDep
) -> UploadResponse:
    # one byte over the limit is enough for the service to reject, without buffering the rest
    content = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    result = await ingestion.ingest_upload(session, file.filename or "", content)
    return await _upload_response(session, response, result)


@router.post("/github", status_code=status.HTTP_202_ACCEPTED, response_model=UploadResponse)
async def register_github(
    body: GithubRequest, response: Response, session: SessionDep, ingestion: IngestionDep
) -> UploadResponse:
    result = await ingestion.register_github(session, body.url, body.branch)
    return await _upload_response(session, response, result)


@router.get("", response_model=list[DocumentOut])
async def list_documents(
    session: SessionDep,
    source_type: SourceType | None = None,
    status: DocumentStatus | None = None,
) -> list[DocumentOut]:
    documents = await DocumentRepository(session).list(source_type, status)
    # ponytail: one job query per document, batch it if the list grows large
    return [await _to_out(session, document) for document in documents]


@router.get("/{document_id}", response_model=DocumentOut)
async def get_document(document_id: UUID, session: SessionDep) -> DocumentOut:
    document = await DocumentRepository(session).get(document_id)
    if document is None:
        raise NotFoundError("Document not found")
    return await _to_out(session, document)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: UUID, session: SessionDep, ingestion: IngestionDep) -> None:
    await ingestion.delete_document(session, document_id)


@router.post("/{document_id}/reindex", status_code=status.HTTP_202_ACCEPTED, response_model=JobOut)
async def reindex_document(document_id: UUID, session: SessionDep, ingestion: IngestionDep):
    return await ingestion.reindex(session, document_id)
