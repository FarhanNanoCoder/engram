from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AppSetting


class AppSettingRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get(self, key: str) -> dict | None:
        row = await self.session.get(AppSetting, key)
        return row.value if row else None

    async def upsert(self, key: str, value: dict) -> None:
        await self.session.execute(
            insert(AppSetting)
            .values(key=key, value=value)
            .on_conflict_do_update(index_elements=[AppSetting.key], set_={"value": value})
        )
