"""OAuth for remote MCP servers. The SDK does discovery, registration, PKCE and refresh."""

from datetime import UTC, datetime, timedelta
from functools import cache
from uuid import UUID

from mcp.client.oauth import Challenge as OAuthChallenge
from mcp.client.oauth import OAuthApp, OAuthError, StoreKey
from sqlalchemy import delete, or_, select
from sqlalchemy.dialects.postgresql import insert

from app.core.config import settings
from app.core.crypto import decrypt, encrypt
from app.core.text import strip_nul
from app.db.models import McpOAuthEntry
from app.db.session import SessionLocal

# ponytail: single-user app without login, so one user and one browser session. Key both to the
# signed-in user once there are accounts.
USER = "local"
CALLBACK_PATH = "/mcp/oauth/callback/{issuer_hash}"
MAX_DETAIL_CHARS = 300


class DbOAuthStore:
    async def get(self, key: StoreKey) -> str | None:
        async with SessionLocal() as session:
            row = await session.get(McpOAuthEntry, str(key))
            return _value(row)

    async def compare_and_set(
        self, key: StoreKey, expected: str | None, value: str | None, ttl: int | None
    ) -> bool:
        now = datetime.now(UTC)
        fields = {
            "server_id": UUID(key.context.account) if key.context else None,
            "kind": key.kind,
            "value_encrypted": encrypt(value) if value is not None else "",
            "expires_at": now + timedelta(seconds=ttl) if ttl is not None else None,
        }
        async with SessionLocal() as session, session.begin():
            await session.execute(delete(McpOAuthEntry).where(McpOAuthEntry.expires_at <= now))
            row = await session.get(McpOAuthEntry, str(key), with_for_update=True)
            if _value(row) != expected:
                return False
            if value is None:
                await session.delete(row)
            elif row is None:
                # loses cleanly when another request inserted the key first
                statement = insert(McpOAuthEntry).values(key=str(key), **fields)
                inserted = await session.scalar(
                    statement.on_conflict_do_nothing().returning(McpOAuthEntry.key)
                )
                return inserted is not None
            else:
                for name, content in fields.items():
                    setattr(row, name, content)
        return True


def _value(row: McpOAuthEntry | None) -> str | None:
    if row is None or (row.expires_at is not None and row.expires_at <= datetime.now(UTC)):
        return None
    return decrypt(row.value_encrypted)


def redirect_base() -> str:
    return f"{settings.public_api_url.rstrip('/')}{settings.api_prefix}"


@cache
def oauth_app() -> OAuthApp:
    return OAuthApp("Engram", store=DbOAuthStore(), redirect_uri=redirect_base() + CALLBACK_PATH)


def auth_for(server_id: UUID, url: str):
    return oauth_app().auth(url, user_id=USER, account=str(server_id))


async def start(server_id: UUID, url: str, challenge: OAuthChallenge | None) -> str:
    request = await auth_for(server_id, url).start_authorization(challenge, session_id=USER)
    return request.url


async def finish(issuer_hash: str, query: str) -> UUID:
    path = CALLBACK_PATH.format(issuer_hash=issuer_hash)
    result = await oauth_app().finish_authorization(
        f"{redirect_base()}{path}?{query}", user_id=USER, session_id=USER
    )
    return UUID(result.account)


def describe(exc: OAuthError, server_name: str) -> str:
    if exc.reason not in ("registration_refused", "registration_not_supported"):
        return strip_nul(str(exc)[:MAX_DETAIL_CHARS])
    detail = str(exc)
    if exc.response is not None:
        body = exc.response.text.strip() or exc.response.reason_phrase
        detail = f"HTTP {exc.response.status_code} {body}"
    return strip_nul(f"{server_name} rejected client registration: {detail[:MAX_DETAIL_CHARS]}")


async def connected_ids() -> set[UUID]:
    query = select(McpOAuthEntry.server_id).where(McpOAuthEntry.kind == "tokens")
    async with SessionLocal() as session:
        return set(await session.scalars(query))


async def forget(server_id: UUID, url: str, *, revoke: bool = False) -> None:
    if revoke:
        try:
            await auth_for(server_id, url).delete_tokens()
        except OAuthError:
            pass  # the local copy is removed below either way
    async with SessionLocal() as session, session.begin():
        await session.execute(
            delete(McpOAuthEntry).where(
                or_(
                    McpOAuthEntry.server_id == server_id,
                    McpOAuthEntry.expires_at <= datetime.now(UTC),
                )
            )
        )
