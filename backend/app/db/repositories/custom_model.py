from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import CustomModel


class CustomModelRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def add(self, **fields) -> CustomModel:
        model = CustomModel(**fields)
        self.session.add(model)
        await self.session.flush()
        return model

    async def get(self, custom_id: UUID) -> CustomModel | None:
        return await self.session.get(CustomModel, custom_id)

    async def list(self) -> list[CustomModel]:
        query = select(CustomModel).order_by(CustomModel.created_at, CustomModel.id)
        return list(await self.session.scalars(query))

    async def delete(self, model: CustomModel) -> None:
        await self.session.delete(model)
        await self.session.flush()
