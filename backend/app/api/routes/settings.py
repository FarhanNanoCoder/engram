from fastapi import APIRouter, status

from app.agents.background_models import KEY, get_background_models
from app.agents.providers.management import (
    delete_openrouter_key,
    describe_openrouter,
    save_openrouter_key,
)
from app.agents.providers.registry import get_provider
from app.api.dependencies import SessionDep
from app.core.exceptions import NotFoundError, ValidationError
from app.db.repositories import AppSettingRepository
from app.schemas.settings import BackgroundModels, ProviderCredentialIn, ProviderCredentialOut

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


background_router = APIRouter(prefix="/settings/background-models", tags=["settings"])


@background_router.get("", response_model=BackgroundModels)
async def read_background_models() -> BackgroundModels:
    return await get_background_models()


@background_router.put("", response_model=BackgroundModels)
async def save_background_models(body: BackgroundModels, session: SessionDep) -> BackgroundModels:
    uses_openrouter = "openrouter" in (body.title.provider, body.memory.provider)
    if uses_openrouter and not (await get_provider("openrouter")).api_key:
        raise ValidationError("No OpenRouter API key configured — add one in Settings")
    await AppSettingRepository(session).upsert(KEY, body.model_dump())
    await session.commit()
    return body
