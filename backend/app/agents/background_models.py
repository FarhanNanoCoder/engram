"""Which model does the background work (titles, thread memory); env defaults, DB overrides."""

from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.logging import get_logger
from app.db.repositories import AppSettingRepository
from app.db.session import SessionLocal
from app.schemas.settings import BackgroundModel, BackgroundModels

log = get_logger(__name__)
KEY = "background_models"


def defaults() -> BackgroundModels:
    return BackgroundModels(
        title=BackgroundModel(provider="ollama", model=settings.title_model),
        memory=BackgroundModel(provider=settings.memory_provider, model=settings.memory_model),
    )


async def get_background_models() -> BackgroundModels:
    try:
        async with SessionLocal() as session:
            stored = await AppSettingRepository(session).get(KEY)
    except (SQLAlchemyError, OSError):
        log.warning("background_models_unavailable", exc_info=True)
        stored = None
    return BackgroundModels.model_validate(stored) if stored else defaults()
