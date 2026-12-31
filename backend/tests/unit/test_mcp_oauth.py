import base64
import hashlib
import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx2
import pytest
from mcp.client.oauth import (
    AuthorizationRequiredError,
    InMemoryOAuthStore,
    OAuthApp,
    OAuthError,
    issuer_hash,
)

from app.core.crypto import encrypt
from app.mcp import client, oauth, service

SERVER = "https://mcp.test/mcp"
ISSUER = "https://auth.test"


def authorization_server(requests, *, registration_status=201):
    def handler(request):
        requests.append(request)
        path = request.url.path
        if path.startswith("/.well-known/oauth-protected-resource"):
            return httpx2.Response(
                200, json={"resource": SERVER, "authorization_servers": [ISSUER]}
            )
        if path.startswith("/.well-known/oauth-authorization-server"):
            return httpx2.Response(
                200,
                json={
                    "issuer": ISSUER,
                    "authorization_endpoint": f"{ISSUER}/authorize",
                    "token_endpoint": f"{ISSUER}/token",
                    "registration_endpoint": f"{ISSUER}/register",
                    "code_challenge_methods_supported": ["S256"],
                },
            )
        if path == "/register":
            if registration_status != 201:
                return httpx2.Response(registration_status, text="client not approved")
            return httpx2.Response(201, json={**json.loads(request.content), "client_id": "cid"})
        if path == "/token":
            return httpx2.Response(
                200, json={"access_token": "at", "refresh_token": "rt", "token_type": "Bearer"}
            )
        return httpx2.Response(404)

    return handler


def use(monkeypatch, handler):
    app = OAuthApp(
        "Engram",
        store=InMemoryOAuthStore(),
        redirect_uri=oauth.redirect_base() + oauth.CALLBACK_PATH,
        http_client_factory=lambda: httpx2.AsyncClient(transport=httpx2.MockTransport(handler)),
    )
    monkeypatch.setattr(oauth, "oauth_app", lambda: app)


async def test_discovery_registration_pkce_and_callback(monkeypatch):
    requests, server_id = [], uuid4()
    use(monkeypatch, authorization_server(requests))

    url = await oauth.start(server_id, SERVER, None)
    query = {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}
    assert url.startswith(f"{ISSUER}/authorize?") and query["client_id"] == "cid"
    assert query["code_challenge_method"] == "S256" and query["resource"] == SERVER
    assert query["redirect_uri"].endswith(f"/mcp/oauth/callback/{issuer_hash(ISSUER)}")

    with pytest.raises(OAuthError):
        await oauth.finish(issuer_hash(ISSUER), "code=abc&state=forged")
    callback = f"code=abc&state={query['state']}"
    assert await oauth.finish(issuer_hash(ISSUER), callback) == server_id

    form = parse_qs(next(r for r in requests if r.url.path == "/token").content.decode())
    digest = hashlib.sha256(form["code_verifier"][0].encode()).digest()
    assert base64.urlsafe_b64encode(digest).decode().rstrip("=") == query["code_challenge"]
    tokens = await oauth.auth_for(server_id, SERVER).get_tokens()
    assert (tokens.access_token, tokens.refresh_token) == ("at", "rt")


async def test_rejected_registration_shows_the_servers_answer(monkeypatch):
    use(monkeypatch, authorization_server([], registration_status=403))
    with pytest.raises(OAuthError) as caught:
        await oauth.start(uuid4(), SERVER, None)
    assert oauth.describe(caught.value, "Figma") == (
        "Figma rejected client registration: HTTP 403 client not approved"
    )


def test_stored_values_are_encrypted_and_expire():
    row = SimpleNamespace(value_encrypted=encrypt("secret"), expires_at=None)
    assert "secret" not in row.value_encrypted and oauth._value(row) == "secret"
    row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    assert oauth._value(row) is None


async def test_401_without_a_token_is_needs_auth(monkeypatch):
    wrapped = ExceptionGroup("", [AuthorizationRequiredError()])
    assert isinstance(client._failure(wrapped, client.UpstreamError), client.McpAuthRequiredError)

    async def list_tools(_):
        raise client._failure(wrapped, client.UpstreamError)

    async def nothing(*_):
        pass

    monkeypatch.setattr(service, "list_tools", list_tools)
    monkeypatch.setattr(service, "target_of", lambda _: None)
    monkeypatch.setattr(service, "_commit", nothing)
    server = SimpleNamespace(tools=["old"], status="connected", last_error="x")
    await service._sync(SimpleNamespace(commit=nothing), server)
    assert (server.status, server.tools, server.last_error) == ("needs_auth", [], None)


def test_a_users_authorization_header_wins_over_oauth(monkeypatch):
    monkeypatch.setattr(service, "unseal", lambda _: {"authorization": "Bearer x"})
    server = SimpleNamespace(id=uuid4(), url=SERVER, transport="sse", headers_encrypted="x")
    assert service.target_of(server).auth is None
