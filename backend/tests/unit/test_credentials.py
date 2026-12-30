from pydantic import SecretStr

from app.agents.providers import credentials
from app.core.config import settings
from app.core.crypto import decrypt, encrypt


def test_crypto_roundtrip_and_wrong_key(monkeypatch):
    token = encrypt("sk-or-v1-secret")

    assert "secret" not in token
    assert decrypt(token) == "sk-or-v1-secret"

    monkeypatch.setattr(settings, "secret_key", SecretStr("rotated"))
    assert decrypt(token) is None


def test_mask():
    assert credentials.mask("sk-or-v1-abcdwxyz") == "sk-o…wxyz"
    assert credentials.mask("12345678") == "…"


async def test_resolution_order(monkeypatch):
    stored = credentials.Credential("from-db", "database")

    async def lookup():
        return stored

    monkeypatch.setattr(credentials, "_stored_credential", lookup)
    monkeypatch.setattr(settings, "openrouter_api_key", SecretStr("from-env"))
    assert await credentials.openrouter_credential() == stored

    stored = None
    assert await credentials.openrouter_credential() == credentials.Credential("from-env", "env")

    monkeypatch.setattr(settings, "openrouter_api_key", SecretStr(""))
    assert await credentials.openrouter_credential() is None
