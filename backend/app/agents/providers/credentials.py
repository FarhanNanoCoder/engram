from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from app.core.config import settings
from app.core.crypto import decrypt
from app.db.repositories import ProviderCredentialRepository
from app.db.session import SessionLocal


@dataclass(frozen=True)
class Credential:
    api_key: str = field(repr=False)
    source: Literal["database", "env"]
    updated_at: datetime | None = None


async def _stored_credential() -> Credential | None:
    async with SessionLocal() as session:
        row = await ProviderCredentialRepository(session).get("openrouter")
    if row and (api_key := decrypt(row.api_key_encrypted)):
        return Credential(api_key, "database", row.updated_at)
    return None


async def openrouter_credential() -> Credential | None:
    if stored := await _stored_credential():
        return stored
    api_key = settings.openrouter_api_key.get_secret_value()
    return Credential(api_key, "env") if api_key else None


def mask(api_key: str) -> str:
    # first4…last4 of a very short key would reveal all of it
    return f"{api_key[:4]}…{api_key[-4:]}" if len(api_key) > 8 else "…"
