from uuid import UUID

from fastapi import APIRouter, status

from app.agents.providers.custom_models import (
    add_custom_model,
    delete_custom_model,
    rename_custom_model,
)
from app.api.dependencies import SessionDep
from app.db.repositories import CustomModelRepository
from app.schemas.settings import CustomModelIn, CustomModelOut, CustomModelPatch

router = APIRouter(prefix="/settings/models", tags=["settings"])


@router.get("", response_model=list[CustomModelOut])
async def list_custom_models(session: SessionDep):
    return await CustomModelRepository(session).list()


@router.post("", response_model=CustomModelOut, status_code=status.HTTP_201_CREATED)
async def create_custom_model(body: CustomModelIn, session: SessionDep):
    return await add_custom_model(session, body.model_id, body.display_name)


@router.patch("/{custom_id}", response_model=CustomModelOut)
async def update_custom_model(custom_id: UUID, body: CustomModelPatch, session: SessionDep):
    return await rename_custom_model(session, custom_id, body.display_name)


@router.delete("/{custom_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_custom_model(custom_id: UUID, session: SessionDep) -> None:
    await delete_custom_model(session, custom_id)
