from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from app.core.exceptions import ConflictError, NotFoundError, UpstreamError
from app.core.logging import get_logger
from app.db.models import McpServer, McpStatus
from app.db.repositories import McpServerRepository
from app.db.session import SessionLocal
from app.mcp.client import McpTarget, list_tools, same_origin
from app.mcp.headers import seal, unseal
from app.mcp.naming import exposed_names
from app.schemas.mcp import McpServerCreate, McpServerOut, McpServerUpdate, McpToolOut

log = get_logger(__name__)
DUPLICATE = "A server with this name already exists"


def target_of(server: McpServer) -> McpTarget:
    return McpTarget(server.url, server.transport, unseal(server.headers_encrypted))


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


async def record_call(server_id: UUID, error: str | None) -> None:
    """Keep the stored status in step with a tool call, outside the chat transaction."""
    try:
        async with SessionLocal() as session:
            server = await McpServerRepository(session).get(server_id)
            if server is None or (error is None and server.status != McpStatus.ERROR):
                return
            server.status = McpStatus.ERROR if error else McpStatus.CONNECTED
            server.last_error, server.last_checked_at = error, datetime.now(UTC)
            await session.commit()
    except Exception:
        log.exception("mcp_status_not_recorded", extra={"server_id": str(server_id)})


def _header_names(server: McpServer) -> list[str]:
    try:
        return list(unseal(server.headers_encrypted))
    except UpstreamError:
        return []


def _out(server: McpServer, names: dict[tuple[UUID, str], str]) -> McpServerOut:
    return McpServerOut(
        id=server.id,
        name=server.name,
        url=server.url,
        transport=server.transport,
        enabled=server.enabled,
        status=server.status,
        last_error=server.last_error,
        last_checked_at=server.last_checked_at,
        header_names=_header_names(server),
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
    return _out(server, exposed_names(await McpServerRepository(session).list()))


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
    return [_out(server, names) for server in servers]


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
