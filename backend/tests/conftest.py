import os

import pytest

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://test:test@localhost/test")
os.environ.setdefault("SECRET_KEY", "test-secret")


class WordEncoding:
    def encode(self, text: str, **_) -> list[str]:
        return text.split()


@pytest.fixture(autouse=True)
def offline_tokens(monkeypatch):
    """tiktoken downloads its vocabulary on first use; count words instead."""
    monkeypatch.setattr("app.core.tokens.get_encoding", WordEncoding)


@pytest.fixture(autouse=True)
def no_local_models(monkeypatch):
    """No saved models in the database and no Ollama server unless a test brings its own."""
    from app.agents.providers import catalog, ollama
    from app.core.exceptions import UpstreamError

    async def none():
        return []

    async def offline(*_, **__):
        raise UpstreamError(ollama.NOT_RUNNING)

    monkeypatch.setattr(catalog, "custom_models", none)
    monkeypatch.setattr(ollama, "_request", offline)
