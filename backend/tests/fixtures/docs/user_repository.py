"""Persistence for user accounts in the Meridian auth service."""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

import asyncpg


@dataclass
class User:
    id: UUID
    email: str
    password_hash: str
    locked_until: datetime | None


class UserRepository:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    async def find_by_email(self, email: str) -> User | None:
        row = await self._pool.fetchrow(
            "SELECT id, email, password_hash, locked_until FROM users WHERE email = lower($1)",
            email,
        )
        return User(**row) if row else None

    async def record_failed_login(self, user_id: UUID) -> int:
        """Count failures inside the rolling fifteen minute window."""
        await self._pool.execute("INSERT INTO login_failures (user_id) VALUES ($1)", user_id)
        return await self._pool.fetchval(
            "SELECT count(*) FROM login_failures "
            "WHERE user_id = $1 AND created_at > now() - interval '15 minutes'",
            user_id,
        )

    async def lock(self, user_id: UUID, until: datetime) -> None:
        await self._pool.execute("UPDATE users SET locked_until = $2 WHERE id = $1", user_id, until)
