from uuid import UUID

from fastapi import APIRouter, status

from app.api.dependencies import SessionDep
from app.mcp.service import (
    create_server,
    delete_server,
    list_servers,
    refresh_server,
    update_server,
)
from app.schemas.mcp import McpServerCreate, McpServerOut, McpServerUpdate

router = APIRouter(prefix="/mcp/servers", tags=["mcp"])


@router.get("", response_model=list[McpServerOut])
async def list_mcp_servers(session: SessionDep):
    return await list_servers(session)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=McpServerOut)
async def create_mcp_server(body: McpServerCreate, session: SessionDep):
    return await create_server(session, body)


@router.patch("/{server_id}", response_model=McpServerOut)
async def update_mcp_server(server_id: UUID, body: McpServerUpdate, session: SessionDep):
    return await update_server(session, server_id, body)


@router.delete("/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_mcp_server(server_id: UUID, session: SessionDep) -> None:
    await delete_server(session, server_id)


@router.post("/{server_id}/refresh", response_model=McpServerOut)
async def refresh_mcp_server(server_id: UUID, session: SessionDep):
    return await refresh_server(session, server_id)
