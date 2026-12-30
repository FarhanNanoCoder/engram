# Remote MCP servers

Engram can connect to remote [Model Context Protocol](https://modelcontextprotocol.io) servers. Their tools are offered to the chat agent next to the built-in tools. See [architecture.md](architecture.md) for the full picture.

## Behaviour

- Transports: `streamable_http` (default) and `sse` (legacy). Remote only — no stdio, nothing is spawned locally.
- Adding or refreshing a server connects, runs `initialize` + `tools/list`, and caches the tool list in PostgreSQL. A failed connect clears the cached list and sets `status: error` with `last_error`. Chat turns use the cache to bind tools; a connection is opened only when the model calls one of that server's tools.
- If a call cannot connect (or the connection drops), the server is marked `error`. A successful call marks it `connected` again. A tool error or a slow tool does not change the status.
- A server in `error` offers no tools until you refresh it, or change its URL, transport or headers.
- Only **enabled** servers with status `connected` contribute tools. Individual tools can be disabled per server.
- Tool names exposed to the LLM: `mcp_<server_slug>_<tool>`, sanitized to `[a-zA-Z0-9_-]`, max 64 chars, unique. The description is prefixed with `[MCP: <server name>]`.
- Arguments must be a JSON object; schema validation is left to the MCP server. Result: text content joined, truncated to `MCP_MAX_RESULT_CHARS`, returned to the model as untrusted output (same rule as retrieved documents). If there is no content, structured content is returned as JSON. Non-text content is summarized as `[<type> content omitted]`. `isError` results and transport failures become a failed tool execution, not a failed chat.
- Calls time out after `MCP_TIMEOUT_SECONDS`. Each call is persisted in `tool_executions` like built-in tools.
- Headers (e.g. `Authorization: Bearer …`) are stored encrypted with the same Fernet key as provider credentials. The API returns header names only, never values. At most 20 headers; names and values are validated. If they can no longer be decrypted, the server is marked `error`; enter them again.
- Changing the URL to another origin (scheme, host or port) removes the stored headers unless new ones are sent in the same request.
- URL must be `http` or `https`. Single-user MVP: the backend will reach whatever URL the user enters (no SSRF allowlist yet).

## UI

A right panel, on every page (`frontend/src/features/mcp/`). It is a slide-over sheet below 1400 px and docked above (next to the Context panel only from 1700 px). Open it from the MCP button in the left sidebar footer or with Ctrl/Cmd+Shift+M. You can add, edit, refresh and delete servers, and switch individual tools on or off. The edit form warns when a new URL host will clear stored headers.

## Data

Table `mcp_servers`: `id` (uuid), `name` (unique, 1..40), `url`, `transport`, `headers_encrypted` (text, nullable), `enabled` (bool, default true), `disabled_tools` (jsonb list), `tools` (jsonb list of `{name, description, input_schema}`), `status` (`unknown` | `connected` | `error`), `last_error`, `last_checked_at`, `created_at`, `updated_at`. Migration `0003_mcp_servers`.

Settings: `MCP_TIMEOUT_SECONDS=30`, `MCP_MAX_RESULT_CHARS=8000`.

## API (`/api/v1`)

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/mcp/servers` | | `McpServerOut[]` |
| POST | `/mcp/servers` | `McpServerCreate` | 201 `McpServerOut` (connects immediately; saved even if the connection fails, with `status: error`) |
| PATCH | `/mcp/servers/{id}` | `McpServerUpdate` | `McpServerOut` (reconnects if url/transport/headers changed) |
| DELETE | `/mcp/servers/{id}` | | 204 |
| POST | `/mcp/servers/{id}/refresh` | | `McpServerOut` |

```
McpServerCreate { name: str, url: str, transport: "streamable_http"|"sse" = "streamable_http", headers: {str: str} = {}, enabled: bool = true }
McpServerUpdate { name?, url?, transport?, headers?: {str: str} (replaces all when present), enabled?: bool, disabled_tools?: str[] }
McpToolOut      { name, description, input_schema: object, enabled: bool, exposed_name: str }
McpServerOut    { id, name, url, transport, enabled, status, last_error, last_checked_at, header_names: str[], tools: McpToolOut[], created_at, updated_at }
```

Duplicate name → 409. Invalid URL → 422.
