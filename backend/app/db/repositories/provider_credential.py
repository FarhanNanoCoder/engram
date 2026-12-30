from sqlalchemy import delete, func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ProviderCredential


class ProviderCredentialRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get(self, provider: str) -> ProviderCredential | None:
        return await self.session.get(ProviderCredential, provider)

    async def upsert(self, provider: str, api_key_encrypted: str) -> None:
        statement = insert(ProviderCredential).values(
            provider=provider, api_key_encrypted=api_key_encrypted
        )
        await self.session.execute(
            statement.on_conflict_do_update(
                index_elements=[ProviderCredential.provider],
                set_={"api_key_encrypted": api_key_encrypted, "updated_at": func.now()},
            )
        )

    async def delete(self, provider: str) -> None:
        await self.session.execute(
            delete(ProviderCredential).where(ProviderCredential.provider == provider)
        )
