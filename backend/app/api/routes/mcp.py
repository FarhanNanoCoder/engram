from html import escape
from uuid import UUID

from fastapi import APIRouter, Request, status
from fastapi.responses import HTMLResponse

from app.api.dependencies import SessionDep
from app.core.exceptions import AppError
from app.mcp.oauth import CALLBACK_PATH
from app.mcp.service import (
    create_server,
    delete_server,
    disconnect_oauth,
    finish_oauth,
    list_servers,
    refresh_server,
    start_oauth,
    update_server,
)
from app.schemas.mcp import McpOAuthStart, McpServerCreate, McpServerOut, McpServerUpdate

router = APIRouter(tags=["mcp"])


@router.get("/mcp/servers", response_model=list[McpServerOut])
async def list_mcp_servers(session: SessionDep):
    return await list_servers(session)


@router.post("/mcp/servers", status_code=status.HTTP_201_CREATED, response_model=McpServerOut)
async def create_mcp_server(body: McpServerCreate, session: SessionDep):
    return await create_server(session, body)


@router.patch("/mcp/servers/{server_id}", response_model=McpServerOut)
async def update_mcp_server(server_id: UUID, body: McpServerUpdate, session: SessionDep):
    return await update_server(session, server_id, body)


@router.delete("/mcp/servers/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_mcp_server(server_id: UUID, session: SessionDep) -> None:
    await delete_server(session, server_id)


@router.post("/mcp/servers/{server_id}/refresh", response_model=McpServerOut)
async def refresh_mcp_server(server_id: UUID, session: SessionDep):
    return await refresh_server(session, server_id)


@router.post("/mcp/servers/{server_id}/oauth/start", response_model=McpOAuthStart)
async def start_mcp_oauth(server_id: UUID, session: SessionDep):
    return McpOAuthStart(authorization_url=await start_oauth(session, server_id))


@router.post("/mcp/servers/{server_id}/oauth/disconnect", response_model=McpServerOut)
async def disconnect_mcp_oauth(server_id: UUID, session: SessionDep):
    return await disconnect_oauth(session, server_id)


@router.get(CALLBACK_PATH, response_class=HTMLResponse, include_in_schema=False)
async def mcp_oauth_callback(issuer_hash: str, request: Request, session: SessionDep):
    """Where the authorization server sends the browser back. The app polls for the result."""
    try:
        server = await finish_oauth(session, issuer_hash, request.url.query)
    except AppError as exc:
        return _page("Sign-in failed", exc.message, exc.status_code)
    return _page(f"Signed in to {server.name}", "You can close this tab.", close=True)


def _page(title: str, detail: str, status_code: int = 200, *, close: bool = False) -> HTMLResponse:
    script = "<script>window.close()</script>" if close else ""
    return HTMLResponse(
        f'<!doctype html><meta charset="utf-8"><title>{escape(title)}</title>'
        f'<body style="font-family:system-ui;padding:2rem">'
        f"<h1>{escape(title)}</h1><p>{escape(detail)}</p>{script}",
        status_code=status_code,
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
    )
