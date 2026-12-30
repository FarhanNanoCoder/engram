from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.db.repositories import ingestion_job as jobs_module
from app.ingestion import service as service_module
from app.retrieval.vector_store import _filter


@pytest.mark.parametrize(
    "retry_count,status,requeued", [(0, "QUEUED", 1), (2, "FAILED", 0)], ids=["retry", "give_up"]
)
async def test_stale_job_attempts_are_counted(retry_count, status, requeued):
    job = SimpleNamespace(
        status="RUNNING", stage="embedding", retry_count=retry_count, max_retries=3, document_id=1
    )
    document = SimpleNamespace(status="PROCESSING", error_message=None)

    class Session:
        async def scalars(self, query):
            return SimpleNamespace(all=lambda: [job])

        async def get(self, model, key):
            return document

        async def flush(self):
            pass

    assert await jobs_module.IngestionJobRepository(Session()).requeue_stale(600) == requeued
    assert (job.status, job.retry_count) == (status, retry_count + 1)
    assert document.status == ("FAILED" if status == "FAILED" else "PROCESSING")


@pytest.mark.parametrize("status,duplicate", [("FAILED", False), ("COMPLETED", True)])
async def test_uploading_a_failed_document_again_retries_it(
    monkeypatch, tmp_path, status, duplicate
):
    path = tmp_path / "gone" / "a.md"
    document = SimpleNamespace(id=uuid4(), status=status, file_path=str(path))

    class Documents:
        def __init__(self, _):
            pass

        async def get_by_hash(self, content_hash):
            return document

        async def get(self, document_id):
            return document

        async def update(self, target, **fields):
            vars(target).update(fields)

    class Jobs(Documents):
        async def latest_for_document(self, document_id):
            return SimpleNamespace(status="FAILED")

        async def create(self, document_id, max_retries):
            return SimpleNamespace(status="QUEUED")

    class Session:
        async def commit(self):
            pass

        async def refresh(self, _):
            pass

    monkeypatch.setattr(service_module, "DocumentRepository", Documents)
    monkeypatch.setattr(service_module, "IngestionJobRepository", Jobs)

    service = service_module.IngestionService(store=object())
    _, job, is_duplicate = await service.ingest_upload(Session(), "a.md", b"# A")

    assert is_duplicate is duplicate
    assert path.exists() is not duplicate
    assert document.status == (status if duplicate else "PENDING")
    assert job.status == ("FAILED" if duplicate else "QUEUED")


def test_code_filter_also_matches_repository_code():
    [code] = _filter({"source_type": "code"}).must
    assert [(c.key, c.match.value) for c in code.should] == [
        ("source_type", "code"),
        ("content_kind", "code"),
    ]
    [markdown] = _filter({"source_type": "markdown"}).must
    assert markdown.key == "source_type"
