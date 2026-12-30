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
