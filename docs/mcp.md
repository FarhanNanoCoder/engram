# Remote MCP servers

Engram can connect to remote [Model Context Protocol](https://modelcontextprotocol.io) servers. Their tools are offered to the chat agent next to the built-in tools. See [architecture.md](architecture.md) for the full picture.

## Behaviour

- Transports: `streamable_http` (default) and `sse` (legacy). Remote only — no stdio, nothing is spawned locally.
- Adding or refreshing a server connects, runs `initialize` + `tools/list`, and caches the tool list in PostgreSQL. A failed connect clears the cached list and sets `status: error` with `last_error`. Chat turns use the cache to bind tools; a connection is opened only when the model calls one of that server's tools.
- If a call cannot connect (or the connection drops), the server is marked `error`. A successful call marks it `connected` again. A tool error or a slow tool does not change the status.
- A 401 that cannot be answered with a token sets `needs_auth` instead of `error`, during a chat too.
- A server in `error` offers no tools until you refresh it, or change its URL, transport or headers.
- Only **enabled** servers with status `connected` contribute tools. Individual tools can be disabled per server.
- Tool names exposed to the LLM: `mcp_<server_slug>_<tool>`, sanitized to `[a-zA-Z0-9_-]`, max 64 chars, unique. The description is prefixed with `[MCP: <server name>]`.
- Arguments must be a JSON object; schema validation is left to the MCP server. Result: text content joined, truncated to `MCP_MAX_RESULT_CHARS`, returned to the model as untrusted output (same rule as retrieved documents). If there is no content, structured content is returned as JSON. Non-text content is summarized as `[<type> content omitted]`. `isError` results and transport failures become a failed tool execution, not a failed chat.
- Calls time out after `MCP_TIMEOUT_SECONDS`. Each call is persisted in `tool_executions` like built-in tools.
- Headers (e.g. `Authorization: Bearer …`) are stored encrypted with the same Fernet key as provider credentials. The API returns header names only, never values. At most 20 headers; names and values are validated. If they can no longer be decrypted, the server is marked `error`; enter them again.
- Changing the URL to another origin (scheme, host or port) removes the stored headers unless new ones are sent in the same request.
- URL must be `http` or `https`. Single-user MVP: the backend will reach whatever URL the user enters (no SSRF allowlist yet).

## Sign-in (OAuth)

A server that answers 401 and has no usable token gets `status: needs_auth` and offers no tools. **Connect** signs in as described by the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization). Discovery, Dynamic Client Registration, PKCE (S256) and token refresh are done by the MCP SDK (`mcp.client.oauth`); Engram supplies the database store and the callback (`backend/app/mcp/oauth.py`). For the step-by-step walkthrough and how it fits into a chat turn, see [pipeline.md](pipeline.md#part-c-signing-in-to-an-mcp-server-oauth).

```
UI                     backend                                 authorization server
 | Connect               |                                             |
 |-- oauth/start ------->| 401 -> resource metadata -> AS metadata --->|
 |                       |------------- register client -------------->|
 |<-- authorization_url -|                                             |
 |-- new tab: sign in ------------------------------------------------>|
 |                       |<-- callback/{issuer_hash}?code&state -------|  (browser redirect)
 |                       |------------- code + verifier -------------->|
 |                       | store tokens, connect, list tools           |
 |-- polls the list ---->| status: connected                           |
```

- The redirect URI is `PUBLIC_API_URL` + `/api/v1/mcp/oauth/callback/{issuer_hash}`, one per authorization server. `PUBLIC_API_URL` must be the address your browser uses to reach the API, and its host must be in `ALLOWED_HOSTS`. Plain `http` only works on `localhost`. With `make prod` only the frontend port is published, so set it to `http://localhost:3000`.
- Access tokens are refreshed automatically. If the refresh is refused, the server returns to `needs_auth`.
- Client registration, tokens and pending sign-ins are in `mcp_oauth_entries`, encrypted with the Fernet key. Registration and tokens are deleted with the server, on **Disconnect** (which also asks the provider to revoke the tokens, where supported), or when its URL changes. Pending sign-ins expire on their own.
- An `Authorization` header you enter yourself wins: OAuth is not used for that server.
- Some providers only register approved clients. Their refusal is shown on the server card. Figma's remote server (`https://mcp.figma.com/mcp`) currently answers HTTP 403 to Engram's registration.
- Single-user MVP: every sign-in belongs to the same local user, and the callback is not tied to a browser session.

## UI

A right panel, on every page (`frontend/src/features/mcp/`). It is a slide-over sheet below 1400 px and docked above (next to the Context panel only from 1700 px). Open it from the MCP button in the left sidebar footer or with Ctrl/Cmd+Shift+M. You can add, edit, refresh and delete servers, and switch individual tools on or off. The edit form warns when a new URL host will clear stored headers. A server that needs sign-in shows **Needs sign-in** and a **Connect** button; a signed-in one has **Disconnect** in its menu.

## Data

Table `mcp_servers`: `id` (uuid), `name` (unique, 1..40), `url`, `transport`, `headers_encrypted` (text, nullable), `enabled` (bool, default true), `disabled_tools` (jsonb list), `tools` (jsonb list of `{name, description, input_schema}`), `status` (`unknown` | `connected` | `error` | `needs_auth`), `last_error`, `last_checked_at`, `created_at`, `updated_at`. Migration `0003_mcp_servers`.

Table `mcp_oauth_entries`: `key` (pk), `server_id` (cascade), `kind`, `value_encrypted`, `expires_at`. Migration `0006_mcp_oauth`.

Settings: `PUBLIC_API_URL=http://localhost:8000`, `MCP_TIMEOUT_SECONDS=30`, `MCP_MAX_RESULT_CHARS=8000`.

## API (`/api/v1`)

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/mcp/servers` | | `McpServerOut[]` |
| POST | `/mcp/servers` | `McpServerCreate` | 201 `McpServerOut` (connects immediately; saved even if the connection fails, with `status: error`) |
| PATCH | `/mcp/servers/{id}` | `McpServerUpdate` | `McpServerOut` (reconnects if url/transport/headers changed) |
| DELETE | `/mcp/servers/{id}` | | 204 |
| POST | `/mcp/servers/{id}/refresh` | | `McpServerOut` |
| POST | `/mcp/servers/{id}/oauth/start` | | `{ authorization_url }` (502 with the provider's reason if it refuses; 422 if the server has an `Authorization` header or is not asking for sign-in) |
| POST | `/mcp/servers/{id}/oauth/disconnect` | | `McpServerOut` |
| GET | `/mcp/oauth/callback/{issuer_hash}?code&state` | | HTML page; called by the browser |

```
McpServerCreate { name: str, url: str, transport: "streamable_http"|"sse" = "streamable_http", headers: {str: str} = {}, enabled: bool = true }
McpServerUpdate { name?, url?, transport?, headers?: {str: str} (replaces all when present), enabled?: bool, disabled_tools?: str[] }
McpToolOut      { name, description, input_schema: object, enabled: bool, exposed_name: str }
McpServerOut    { id, name, url, transport, enabled, status, last_error, last_checked_at, auth_type: "none"|"header"|"oauth", header_names: str[], tools: McpToolOut[], created_at, updated_at }
```

Duplicate name → 409. Invalid URL → 422.
