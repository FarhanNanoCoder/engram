from datetime import UTC, datetime
from uuid import UUID

from mcp.client.oauth import OAuthError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    UpstreamError,
    ValidationError,
)
from app.core.logging import get_logger
from app.db.models import McpServer, McpStatus
from app.db.repositories import McpServerRepository
from app.db.session import SessionLocal
from app.mcp import oauth
from app.mcp.client import McpAuthRequiredError, McpTarget, list_tools, same_origin
from app.mcp.headers import seal, unseal
from app.mcp.naming import exposed_names
from app.schemas.mcp import McpServerCreate, McpServerOut, McpServerUpdate, McpToolOut

log = get_logger(__name__)
DUPLICATE = "A server with this name already exists"


def _has_authorization(headers: dict[str, str] | list[str]) -> bool:
    return any(name.lower() == "authorization" for name in headers)


def target_of(server: McpServer) -> McpTarget:
    headers = unseal(server.headers_encrypted)
    auth = None
    # an Authorization header the user entered wins over OAuth
    if not _has_authorization(headers):
        try:
            auth = oauth.auth_for(server.id, server.url)
        except OAuthError:
            log.warning("mcp_oauth_unsupported_url", extra={"server": server.name})
    return McpTarget(server.url, server.transport, headers, auth)


def flag_unreadable(server: McpServer) -> bool:
    try:
        unseal(server.headers_encrypted)
    except UpstreamError as exc:
        if server.last_error != exc.message:
            server.status, server.last_error = McpStatus.ERROR, exc.message
            server.last_checked_at = datetime.now(UTC)
            log.warning("mcp_headers_unreadable", extra={"server": server.name})
        return True
    return False


async def record_call(
    server_id: UUID, error: str | None, failed: McpStatus = McpStatus.ERROR
) -> None:
    """Keep the stored status in step with a tool call, outside the chat transaction."""
    try:
        async with SessionLocal() as session:
            server = await McpServerRepository(session).get(server_id)
            if server is None or (error is None and server.status != McpStatus.ERROR):
                return
            server.status = failed if error else McpStatus.CONNECTED
            server.last_error, server.last_checked_at = error, datetime.now(UTC)
            await session.commit()
    except Exception:
        log.exception("mcp_status_not_recorded", extra={"server_id": str(server_id)})


def _header_names(server: McpServer) -> list[str]:
    try:
        return list(unseal(server.headers_encrypted))
    except UpstreamError:
        return []


def _out(
    server: McpServer, names: dict[tuple[UUID, str], str], signed_in: set[UUID]
) -> McpServerOut:
    headers = _header_names(server)
    if _has_authorization(headers):
        auth_type = "header"
    elif server.id in signed_in or server.status == McpStatus.NEEDS_AUTH:
        auth_type = "oauth"
    else:
        auth_type = "header" if headers else "none"
    return McpServerOut(
        auth_type=auth_type,
        id=server.id,
        name=server.name,
        url=server.url,
        transport=server.transport,
        enabled=server.enabled,
        status=server.status,
        last_error=server.last_error,
        last_checked_at=server.last_checked_at,
        header_names=headers,
        tools=[
            McpToolOut(
                **tool,
                enabled=tool["name"] not in server.disabled_tools,
                exposed_name=names[server.id, tool["name"]],
            )
            for tool in server.tools
        ],
        created_at=server.created_at,
        updated_at=server.updated_at,
    )


async def _describe(session: AsyncSession, server: McpServer) -> McpServerOut:
    names = exposed_names(await McpServerRepository(session).list())
    return _out(server, names, await oauth.connected_ids())


async def _get(session: AsyncSession, server_id: UUID) -> McpServer:
    server = await McpServerRepository(session).get(server_id)
    if server is None:
        raise NotFoundError("MCP server not found")
    return server


async def _ensure_free(session: AsyncSession, name: str) -> None:
    if await McpServerRepository(session).get_by_name(name):
        raise ConflictError(DUPLICATE)


async def _commit(session: AsyncSession) -> None:
    try:
        await session.commit()
    except IntegrityError as exc:
        raise ConflictError(DUPLICATE) from exc
    except StaleDataError as exc:
        raise NotFoundError("MCP server not found") from exc


async def _sync(session: AsyncSession, server: McpServer) -> None:
    # do not hold a connection while waiting on the remote server
    await session.commit()
    try:
        server.tools = await list_tools(target_of(server))
        server.status, server.last_error = McpStatus.CONNECTED, None
    except McpAuthRequiredError:
        server.tools = []
        server.status, server.last_error = McpStatus.NEEDS_AUTH, None
    except UpstreamError as exc:
        server.tools = []
        server.status, server.last_error = McpStatus.ERROR, exc.message
        log.warning("mcp_connect_failed", extra={"server": server.name, "error": exc.message})
    server.last_checked_at = datetime.now(UTC)
    await _commit(session)


async def list_servers(session: AsyncSession) -> list[McpServerOut]:
    servers = await McpServerRepository(session).list()
    for server in servers:
        flag_unreadable(server)
    await session.commit()
    names = exposed_names(servers)
    signed_in = await oauth.connected_ids()
    return [_out(server, names, signed_in) for server in servers]


async def create_server(session: AsyncSession, body: McpServerCreate) -> McpServerOut:
    await _ensure_free(session, body.name)
    try:
        server = await McpServerRepository(session).add(
            **body.model_dump(exclude={"headers"}), headers_encrypted=seal(body.headers)
        )
    except IntegrityError as exc:
        raise ConflictError(DUPLICATE) from exc
    await _commit(session)
    await _sync(session, server)
    return await _describe(session, server)


async def update_server(
    session: AsyncSession, server_id: UUID, body: McpServerUpdate
) -> McpServerOut:
    server = await _get(session, server_id)
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if changes.get("name", server.name) != server.name:
        await _ensure_free(session, changes["name"])
    headers = changes.pop("headers", None)
    moved = changes.get("url", server.url) != server.url
    old_url = server.url
    reconnect = headers is not None or any(
        changes.get(key, getattr(server, key)) != getattr(server, key)
        for key in ("url", "transport")
    )
    if headers is not None:
        server.headers_encrypted = seal(headers)
    elif "url" in changes and not same_origin(server.url, changes["url"]):
        # secrets entered for one origin are never sent to another
        server.headers_encrypted = None
    for key, value in changes.items():
        setattr(server, key, value)
    await _commit(session)
    if moved:
        await oauth.forget(server.id, old_url)
    if reconnect:
        await _sync(session, server)
    return await _describe(session, server)


async def refresh_server(session: AsyncSession, server_id: UUID) -> McpServerOut:
    server = await _get(session, server_id)
    await _sync(session, server)
    return await _describe(session, server)


async def delete_server(session: AsyncSession, server_id: UUID) -> None:
    await McpServerRepository(session).delete(await _get(session, server_id))
    await session.commit()


async def start_oauth(session: AsyncSession, server_id: UUID) -> str:
    server = await _get(session, server_id)
    await session.commit()
    target = target_of(server)
    if target.auth is None:
        raise ValidationError("Remove the Authorization header to sign in with OAuth")
    try:
        # the 401 names the resource metadata and scopes to use
        await list_tools(target)
    except McpAuthRequiredError as exc:
        challenge = exc.challenge
    else:
        await _sync(session, server)
        raise ValidationError("This server is not asking for sign-in")
    try:
        url = await oauth.start(server.id, server.url, challenge)
    except OAuthError as exc:
        message = oauth.describe(exc, server.name)
        await record_call(server.id, message, McpStatus.NEEDS_AUTH)
        raise UpstreamError(message) from exc
    return url


async def finish_oauth(session: AsyncSession, issuer_hash: str, query: str) -> McpServerOut:
    try:
        server_id = await oauth.finish(issuer_hash, query)
    except OAuthError as exc:
        message = oauth.describe(exc, "The server")
        if exc.context and exc.context.account:
            await record_call(UUID(exc.context.account), message, McpStatus.NEEDS_AUTH)
        raise UpstreamError(message) from exc
    return await refresh_server(session, server_id)


async def disconnect_oauth(session: AsyncSession, server_id: UUID) -> McpServerOut:
    server = await _get(session, server_id)
    await session.commit()
    await oauth.forget(server.id, server.url, revoke=True)
    server.tools, server.status, server.last_error = [], McpStatus.NEEDS_AUTH, None
    server.last_checked_at = datetime.now(UTC)
    await _commit(session)
    return await _describe(session, server)
