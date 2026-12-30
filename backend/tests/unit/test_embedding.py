import json

import httpx
import pytest

from app.core.config import settings
from app.core.exceptions import UpstreamError
from app.ingestion import embedding


def _mock(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(
        embedding.httpx,
        "AsyncClient",
        lambda **kw: real(transport=httpx.MockTransport(handler), **kw),
    )


async def test_ollama_embedder_uses_native_api_with_small_context(monkeypatch):
    seen = []

    def handler(request):
        body = json.loads(request.content)
        seen.append((str(request.url), body))
        vectors = [[0.0] * settings.embedding_dimensions] * len(body["input"])
        return httpx.Response(200, json={"embeddings": vectors})

    _mock(monkeypatch, handler)
    monkeypatch.setattr(settings, "embedding_batch_size", 2)
    vectors = await embedding.OllamaEmbedder().embed_documents(["a", "b", "c"])

    assert len(vectors) == 3 and len(seen) == 2
    url, body = seen[0]
    assert url.endswith("/api/embed") and "/v1" not in url
    assert body["options"]["num_ctx"] == settings.embedding_num_ctx
    assert body["keep_alive"] == settings.ollama_keep_alive


async def test_ollama_embedder_rejects_wrong_dimensions(monkeypatch):
    _mock(monkeypatch, lambda r: httpx.Response(200, json={"embeddings": [[0.0, 1.0]]}))
    with pytest.raises(UpstreamError):
        await embedding.OllamaEmbedder().embed_query("x")


async def test_ollama_embedder_maps_http_errors(monkeypatch):
    _mock(monkeypatch, lambda r: httpx.Response(500))
    with pytest.raises(UpstreamError):
        await embedding.OllamaEmbedder().embed_query("x")
