import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.llm import clear_llm_cache
from app.agents.providers.catalog import clear_openrouter_cache
from app.agents.providers.credentials import mask, openrouter_credential
from app.core.config import settings
from app.core.crypto import encrypt
from app.core.exceptions import UpstreamError, ValidationError
from app.db.repositories import ProviderCredentialRepository
from app.schemas.settings import ProviderCredentialOut

VERIFY_TIMEOUT = 15.0
REJECTED = "OpenRouter rejected the API key"
UNVERIFIED = "Could not verify the API key with OpenRouter"


async def _verify(api_key: str) -> None:
    # anything else cannot be sent as a header value
    if not (api_key.isascii() and api_key.isprintable()):
        raise ValidationError(REJECTED)
    try:
        async with httpx.AsyncClient(timeout=VERIFY_TIMEOUT) as client:
            response = await client.get(
                f"{settings.openrouter_base_url.rstrip('/')}/key",
                headers={"Authorization": f"Bearer {api_key}"},
            )
    except httpx.HTTPError as exc:
        raise UpstreamError(UNVERIFIED) from exc
    if response.status_code in (401, 403):
        raise ValidationError(REJECTED)
    if not response.is_success:
        raise UpstreamError(UNVERIFIED)


def _invalidate() -> None:
    clear_openrouter_cache()
    clear_llm_cache()


async def describe_openrouter() -> ProviderCredentialOut:
    credential = await openrouter_credential()
    return ProviderCredentialOut(
        provider="openrouter",
        configured=credential is not None,
        source=credential.source if credential else None,
        api_key_preview=mask(credential.api_key) if credential else None,
        updated_at=credential.updated_at if credential else None,
    )


async def save_openrouter_key(session: AsyncSession, api_key: str) -> ProviderCredentialOut:
    await _verify(api_key)
    await ProviderCredentialRepository(session).upsert("openrouter", encrypt(api_key))
    await session.commit()
    _invalidate()
    return await describe_openrouter()


async def delete_openrouter_key(session: AsyncSession) -> None:
    await ProviderCredentialRepository(session).delete("openrouter")
    await session.commit()
    _invalidate()
