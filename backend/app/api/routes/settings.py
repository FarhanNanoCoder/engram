from fastapi import APIRouter, status

from app.agents.providers.management import (
    delete_openrouter_key,
    describe_openrouter,
    save_openrouter_key,
)
from app.api.dependencies import SessionDep
from app.core.exceptions import NotFoundError
from app.schemas.settings import ProviderCredentialIn, ProviderCredentialOut

router = APIRouter(prefix="/settings/providers", tags=["settings"])


def _require_key_provider(provider: str) -> None:
    if provider != "openrouter":
        raise NotFoundError(f"Provider {provider} does not accept an API key")


@router.get("", response_model=list[ProviderCredentialOut])
async def list_credentials() -> list[ProviderCredentialOut]:
    return [await describe_openrouter()]


@router.put("/{provider}", response_model=ProviderCredentialOut)
async def save_credential(
    provider: str, body: ProviderCredentialIn, session: SessionDep
) -> ProviderCredentialOut:
    _require_key_provider(provider)
    return await save_openrouter_key(session, body.api_key.get_secret_value().strip())


@router.delete("/{provider}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_credential(provider: str, session: SessionDep) -> None:
    _require_key_provider(provider)
    await delete_openrouter_key(session)
