import asyncio
import logging
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import FastAPI, Request
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.orm.exc import StaleDataError

from app.api.middleware import MB, BodyLimit, OriginGuard
from app.core.config import Settings, settings
from app.core.exceptions import NotFoundError
from app.core.logging import configure_logging
from app.core.text import strip_nul
from app.ingestion import pipeline as pipeline_module
from app.ingestion.parsers.base import ParsedDocument, ParsedSection
from app.main import app as real_app
from app.mcp import service
from app.schemas.chat import ChatRequest
from app.schemas.mcp import McpServerUpdate
from app.workers import ingestion_worker as worker


def guarded():
    app = FastAPI()

    @app.post("/echo")
    async def echo(request: Request):
        return {"size": len(await request.body())}

    @app.post("/json")
    async def parsed(body: dict):
        return body

    app.add_middleware(BodyLimit)
    app.add_middleware(OriginGuard)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)
    return TestClient(app, base_url="http://localhost:8000")


def test_app_rejects_unknown_hosts():
    client = TestClient(real_app, base_url="http://evil.example")
    assert client.get("/api/v1/nothing").status_code == 400


@pytest.mark.parametrize(
    "origin,status",
    [
        (None, 200),
        ("http://localhost:5173", 200),
        ("http://localhost:8000", 200),
        ("http://evil.example", 403),
        ("null", 403),
    ],
)
def test_cross_site_writes_are_rejected(origin, status):
    headers = {"Origin": origin} if origin else {}
    assert guarded().post("/echo", headers=headers).status_code == status


def test_body_limits():
    client = guarded()
    big = b"x" * (MB + 1)
    assert client.post("/echo", content=big).status_code == 413
    assert client.post("/echo", content=iter([big])).status_code == 413
    headers = {"content-type": "application/json"}
    assert client.post("/json", content=iter([big]), headers=headers).status_code == 413
    headers = {"content-type": "multipart/form-data; boundary=b"}
    assert client.post("/echo", content=big, headers=headers).json() == {"size": MB + 1}


def test_nul_bytes_are_stripped():
    assert strip_nul({"a\x00": ["b\x00", 1]}) == {"a": ["b", 1]}
    assert ChatRequest(message="h\x00i").message == "hi"
    with pytest.raises(ValidationError):
        ChatRequest(message="\x00")


@pytest.mark.parametrize("key", ["change-me", "<generate-one>" + "x" * 32, "short"])
def test_weak_secret_key_stops_prod_only(key):
    options = {"_env_file": None, "database_url": "postgresql://x", "secret_key": key}
    with pytest.raises(ValidationError) as error:
        Settings(app_env="prod", **options)
    assert key not in str(error.value)
    assert Settings(app_env="dev", **options).weak_secret_key


def test_url_logging_is_silenced():
    configure_logging()
    for name in ("httpx", "httpx2", "httpcore.http11", "mcp.client.sse"):
        assert not logging.getLogger(name).isEnabledFor(logging.INFO)


@pytest.mark.parametrize(
    "url,kept",
    [
        ("https://a.test/other", True),
        ("https://a.test:443/mcp", True),
        ("http://a.test/mcp", False),
        ("https://b.test/mcp", False),
        ("https://a.test:8443/mcp", False),
    ],
)
async def test_headers_never_follow_a_server_to_another_origin(monkeypatch, url, kept):
    server = SimpleNamespace(
        id=uuid4(), name="n", url="https://a.test/mcp", transport="sse", headers_encrypted="sealed"
    )

    async def nothing(*_):
        return server

    for name in ("_get", "_commit", "_sync", "_describe"):
        monkeypatch.setattr(service, name, nothing)
    monkeypatch.setattr(service.oauth, "forget", nothing)
    await service.update_server(None, uuid4(), McpServerUpdate(url=url))
    assert server.headers_encrypted == ("sealed" if kept else None)


async def test_server_deleted_during_refresh_is_a_404():
    class Session:
        async def commit(self):
            raise StaleDataError()

    with pytest.raises(NotFoundError):
        await service._commit(Session())


def test_extracted_text_is_capped(monkeypatch):
    monkeypatch.setattr(settings, "max_extracted_chars", 3)
    monkeypatch.setattr(
        pipeline_module, "parse", lambda *_: ParsedDocument([ParsedSection("abcd")])
    )
    files = [pipeline_module.SourceFile("a.txt", b"abcd")]
    with pytest.raises(pipeline_module.ValidationError, match="more than 3 characters"):
        pipeline_module._extract(SimpleNamespace(source_type="text"), files)


async def test_shutdown_requeues_the_running_job(monkeypatch):
    stop, requeued, job_id = asyncio.Event(), [], uuid4()

    class Pipeline:
        async def run(self, _):
            stop.set()
            await asyncio.sleep(60)

    class Store:
        async def ensure_collection(self):
            pass

    async def claim():
        return job_id

    async def requeue(job):
        requeued.append(job)

    monkeypatch.setattr(worker, "IngestionPipeline", Pipeline)
    monkeypatch.setattr(worker, "get_vector_store", Store)
    monkeypatch.setattr(worker, "_claim_job", claim)
    monkeypatch.setattr(worker, "_requeue", requeue)

    assert await asyncio.wait_for(worker.run_worker(stop), 5) is False
    assert requeued == [job_id]


async def test_truncated_repository_is_recorded_on_the_document(monkeypatch):
    async def fetch(url, branch, path):
        assert (branch, path) == ("main", "docs")
        return [("docs/a.md", "x")], 3

    monkeypatch.setattr(pipeline_module, "fetch_repository", fetch)
    document = SimpleNamespace(
        source_type="github", source_ref="u", meta={"branch": "main", "path": "docs"}
    )
    await pipeline_module.IngestionPipeline(object(), object())._load(document)
    assert document.meta == {
        "branch": "main",
        "path": "docs",
        "truncated": True,
        "files_indexed": 1,
        "files_total": 3,
    }
