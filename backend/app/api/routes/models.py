from fastapi import APIRouter

from app.agents.providers.catalog import catalog
from app.schemas.models import ModelsResponse

router = APIRouter(tags=["models"])


@router.get("/models", response_model=ModelsResponse)
async def list_models() -> ModelsResponse:
    return await catalog()
