from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.providers.catalog import CAPABILITIES, full_openrouter_catalog
from app.agents.providers.registry import get_provider
from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.db.models import CustomModel
from app.db.repositories import CustomModelRepository


async def add_custom_model(
    session: AsyncSession, model_id: str, display_name: str | None
) -> CustomModel:
    if not (await get_provider("openrouter")).api_key:
        raise ValidationError("Add an OpenRouter API key first")
    info = (await full_openrouter_catalog()).get(model_id)
    if info is None:
        raise ValidationError("Model not found on OpenRouter")
    try:
        model = await CustomModelRepository(session).add(
            provider="openrouter",
            model_id=model_id,
            display_name=display_name,
            **{name: getattr(info, name) for name in CAPABILITIES},
        )
    except IntegrityError as exc:
        raise ConflictError(f"Model {model_id} is already added") from exc
    await session.commit()
    return model


async def _existing(repository: CustomModelRepository, custom_id: UUID) -> CustomModel:
    if model := await repository.get(custom_id):
        return model
    raise NotFoundError("Custom model not found")


async def rename_custom_model(
    session: AsyncSession, custom_id: UUID, display_name: str | None
) -> CustomModel:
    model = await _existing(CustomModelRepository(session), custom_id)
    model.display_name = display_name
    await session.commit()
    return model


async def delete_custom_model(session: AsyncSession, custom_id: UUID) -> None:
    repository = CustomModelRepository(session)
    await repository.delete(await _existing(repository, custom_id))
    await session.commit()
