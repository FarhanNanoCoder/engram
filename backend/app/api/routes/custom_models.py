from uuid import UUID

from fastapi import APIRouter, Query, status

from app.agents.providers.custom_models import (
    add_custom_model,
    delete_custom_model,
    rename_custom_model,
    retry_pull,
    search_catalog,
)
from app.agents.providers.ollama import inspect
from app.api.dependencies import SessionDep
from app.db.repositories import CustomModelRepository
from app.schemas.settings import (
    OLLAMA_NAME,
    CatalogModelOut,
    CustomModelIn,
    CustomModelOut,
    CustomModelPatch,
    OllamaModelInfo,
    with_tag,
)

router = APIRouter(prefix="/settings/models", tags=["settings"])


@router.get("", response_model=list[CustomModelOut])
async def list_custom_models(session: SessionDep):
    return await CustomModelRepository(session).list()


@router.get("/catalog", response_model=list[CatalogModelOut])
async def search_models(q: str = Query("", max_length=200), limit: int = Query(20, ge=1, le=50)):
    return await search_catalog(q, limit)


@router.get("/ollama/inspect", response_model=OllamaModelInfo)
async def inspect_ollama_model(name: str = Query(max_length=200, pattern=OLLAMA_NAME)):
    return await inspect(with_tag(name))


@router.post("", response_model=CustomModelOut, status_code=status.HTTP_201_CREATED)
async def create_custom_model(body: CustomModelIn, session: SessionDep):
    return await add_custom_model(
        session, body.model_id, body.display_name, body.provider, body.download
    )


@router.post("/{custom_id}/pull", response_model=CustomModelOut)
async def pull_custom_model(custom_id: UUID, session: SessionDep):
    return await retry_pull(session, custom_id)


@router.patch("/{custom_id}", response_model=CustomModelOut)
async def update_custom_model(custom_id: UUID, body: CustomModelPatch, session: SessionDep):
    return await rename_custom_model(session, custom_id, body.display_name)


@router.delete("/{custom_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_custom_model(custom_id: UUID, session: SessionDep) -> None:
    await delete_custom_model(session, custom_id)
