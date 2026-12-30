from pydantic import SecretStr

from app.agents.providers import credentials, management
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


async def test_env_key_is_previewed_masked(monkeypatch):
    async def lookup():
        return None

    monkeypatch.setattr(credentials, "_stored_credential", lookup)
    monkeypatch.setattr(settings, "openrouter_api_key", SecretStr("sk-or-v1-abcdwxyz"))

    described = await management.describe_openrouter()

    assert (described.source, described.api_key_preview) == ("env", "sk-o…wxyz")
