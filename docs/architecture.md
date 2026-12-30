# Engram architecture

For the end-to-end flow of an upload and a chat message, see [pipeline.md](pipeline.md).

A guide to how Engram works, part by part. The code is the source of truth; paths point you to it.
Product requirements live in [prd.md](prd.md). Deep dives: [model providers](model-providers.md) and
[MCP servers](mcp.md).

Contents: [mental model](#1-what-engram-is) · [system](#2-system-overview) ·
[runtime](#3-runtime-and-deployment) · [backend](#4-backend-layers) · [ingestion](#5-ingestion) ·
[chunks](#6-chunking-and-vector-payload) · [retrieval](#7-retrieval) · [chat](#8-chat-and-the-agent-turn) ·
[tools](#9-tools) · [models](#10-model-providers) · [MCP](#11-remote-mcp-servers) ·
[context](#12-context-utilization) · [data](#13-data-model) · [API](#14-api-reference) ·
[frontend](#15-frontend) · [security](#16-security) · [logs](#17-observability) ·
[config](#18-configuration) · [tests](#19-testing-and-evaluation) · [limits](#20-known-limits-and-next-steps)

---

## 1. What Engram is

Engram is a knowledge assistant for engineers. You give it documents, source files and public GitHub
repositories. It indexes them, and you can search them or ask questions about them. Answers come from
a tool-calling agent and cite the exact file and lines they used.

The 30-second mental model:

1. **Ingest** (slow, in the background): file → text → chunks → vectors.
2. **Retrieve** (fast): question → vector → nearest chunks.
3. **Answer** (the agent): a chat model calls search tools, reads the chunks, writes an answer with `[n]`.

PostgreSQL holds facts (documents, jobs, chats). Qdrant holds vectors and chunk text.

---

## 2. System overview

```
                        +----------------------------+
                        |          Browser           |
                        +-------------+--------------+
                                      | HTTP, REST /api/v1
                        +-------------v--------------+
                        |          frontend          |   dev:  Vite dev server  :5173
                        |  React 19 + shadcn/ui SPA  |   prod: nginx            :3000 -> :80
                        +-------------+--------------+
                                      |
                        +-------------v--------------+        +--------------------------+
                        |   backend (api, FastAPI)   +------->|  OpenRouter (optional)   |
                        |            :8000           +---+    +--------------------------+
                        +--+----------+-----------+--+   |    +--------------------------+
                           |          |           |      +--->|  Remote MCP servers      |
                           |          |           |           +--------------------------+
              +------------v--+   +---v------+    |           +--------------------------+
              |  PostgreSQL   |   |  Qdrant  |    +---------->|  Ollama on the host      |
              |     :5432     |   |  :6333   |    +---------->|  :11434 (chat + embed)   |
              +------------^--+   +---^------+    |           +--------------------------+
                           |          |           |
                        +--+----------+-----------+--+
                        |  worker (same image as api) |------> GitHub (repo tarballs)
                        +-----------------------------+
```

In dev the browser calls the API directly on `:8000`. In prod nginx proxies `/api/` to the backend.
The API and the worker never talk to each other; the `ingestion_jobs` table is their queue.

---

## 3. Runtime and deployment

### Containers (`docker-compose.yml`, project name `engram`)

```
 host machine
 +-----------------------------------------------------------------------------------------+
 |  Ollama (native, :11434) <---- host.docker.internal ----+                               |
 |                                                         |                               |
 |  Docker                                                 |                               |
 |  +-------------+   +-------------+   +------------------+--+   +---------------------+  |
 |  | postgres    |   | qdrant      |   | backend             |   | worker              |  |
 |  | 16-alpine   |   | v1.12.4     |   | alembic + uvicorn   |   | ingestion_worker    |  |
 |  | host :5433  |   | host :6333  |   | host :8000          |   | no port             |  |
 |  +------+------+   +------+------+   +----------+----------+   +----------+----------+  |
 |         |                 |                     |                         |             |
 |   postgres_data      qdrant_data                +------- uploads ---------+             |
 |                                                                                         |
 |  +----------------------+                                                               |
 |  | frontend  host :5173 |                                                               |
 |  +----------------------+                                                               |
 +-----------------------------------------------------------------------------------------+
```

Ollama runs on the host, not in Docker, so it can use the GPU (Metal on macOS). The API writes uploaded
files to the `uploads` volume and the worker reads them from there.

Start order: `postgres` healthy and `qdrant` started, then `backend`, then `worker` once the backend
health check passes. `backend/scripts/entrypoint.sh` runs `alembic upgrade head` before uvicorn, with
`--reload` when `APP_ENV` is `dev` or `local`.

The Postgres host port is `5433` to avoid clashing with a local install. Override with `POSTGRES_HOST_PORT`.

### Dev and prod

| | dev (`make dev`) | prod (`make prod`) |
|---|---|---|
| Compose files | `docker-compose.yml` | plus `docker-compose.prod.yml` |
| Frontend | Vite, hot reload, `:5173` | nginx serving the build, `:3000` |
| Backend code | bind-mounted `./backend` | baked into the image |
| Published ports | 5173, 8000, 6333, 5433 | 3000 only |
| Python deps | `requirements-dev.txt` | `requirements.txt` |
| Restart policy | none | `unless-stopped` |

Both read `backend/.env`. Use its `prod` section for a real deployment.

### Make targets (root `Makefile`)

| Target | What it does |
|---|---|
| `make setup` | create `backend/.env` with a random `SECRET_KEY` (only if missing) |
| `make models` | `ollama pull` the embedding and chat models |
| `make dev` | setup, start Ollama if needed, build and start in the background, wait, print URLs |
| `make stop` | stop the stack and unload the local models from memory |
| `make logs` / `make ps` / `make restart` | follow logs / status / restart api and worker |
| `make migrate` | `alembic upgrade head` |
| `make seed` | upload the sample docs in `backend/tests/fixtures/docs` |
| `make eval` | retrieval evaluation |
| `make test` | backend unit tests, then frontend typecheck, lint and unit tests |
| `make prod` / `make prod-down` | production stack |
| `make clean` | stop and delete volumes (all data) |

---

## 4. Backend layers

```
 +-----------------------------------------------------------------------------------------+
 |  api/            routes, dependencies, request middleware        schemas/ (pydantic)    |
 +-----------------------------------------------------------------------------------------+
                                             |
 +-----------------------------------------------------------------------------------------+
 |  services        ingestion/service   retrieval/service   agents/orchestrator            |
 |                  mcp/service         agents/providers/management                        |
 +-----------------------------------------------------------------------------------------+
                |                                                  |
 +-------------------------------+        +------------------------------------------------+
 |  db/repositories  (SQL only)  |        |  clients: Embedder, VectorStore, ChatOpenAI,   |
 |  db/models        (ORM)       |        |           mcp client, GitHub (httpx)           |
 +---------------+---------------+        +------------------------+-----------------------+
                 |                                                 |
            PostgreSQL                          Qdrant, Ollama, OpenRouter, MCP, GitHub
```

Calls go downward. Simple reads (lists, gets, conversation create and delete) skip the service layer and
use a repository straight from the route.

### Package map (`backend/app/`)

| Path | Job |
|---|---|
| `main.py` | app setup: middleware, CORS, error handlers, ensure the Qdrant collection |
| `api/` | routes, `dependencies.py`, `middleware.py` (request id and latency) |
| `schemas/` | request and response models |
| `core/` | `config`, `logging`, `exceptions`, `crypto`, `tokens`, `observability` |
| `db/` | `session.py`, `models/`, `repositories/`, `migrations/` |
| `ingestion/` | `service` (register, retry, delete), `pipeline`, `parsers/`, `chunkers/`, `embedding`, `sources` (GitHub) |
| `retrieval/` | `vector_store` (Qdrant), `retriever` (dedupe), `service`, `context` (builds `<source>` blocks) |
| `agents/` | `orchestrator`, `agent_loop`, `tools/`, `chains/`, `providers/`, prompts, memory, citations, `think`, `context_usage` |
| `mcp/` | `client`, `service`, `naming`, `headers`, `results` |
| `workers/` | `ingestion_worker` |

### Conventions

- Everything is async (SQLAlchemy + asyncpg, httpx, `AsyncQdrantClient`).
- Repositories only `flush()`. Services (and the few direct routes) `commit()`, so one request is one unit of work.
- Services raise `AppError` subclasses (`core/exceptions.py`). A global handler turns them into
  `{"detail": "..."}`: 400, 404 `NotFoundError`, 409 `ConflictError`, 413 `PayloadTooLargeError`,
  422 `ValidationError`, 502 `UpstreamError`. Anything else is a logged 500.
- LangChain stays inside `agents/` (plus text splitters in `ingestion/chunkers/`).
- `Embedder` and `VectorStore` are small protocols, so either can be swapped.

---

## 5. Ingestion

### From upload to searchable

```
 Browser            API                       Postgres          Worker              Qdrant / Ollama
    |                |                            |                |                       |
    | POST /documents|                            |                |                       |
    |--------------->| check name, type, size     |                |                       |
    |                | sha256(content)            |                |                       |
    |                |--- hash known? ----------->|                |                       |
    |                |    yes: 200, duplicate=true|                |                       |
    |                | no: documents (PENDING)    |                |                       |
    |                |     + job (QUEUED), file ->|                |                       |
    |<--- 202 -------|                            |                |                       |
    |                |                            |<-- requeue ----|                       |
    |                |                            |    stale jobs  |                       |
    |                |                            |<-- claim ------|                       |
    |                |                            |    SKIP LOCKED |                       |
    |                |                            |                | extracting (parse)    |
    |                |                            |                | chunking              |
    |                |                            |                | embedding ----------->|
    |                |                            |                | indexing: upsert ---->|
    |                |                            |                |   then prune stale -->|
    |                |                            |<-- finalizing: chunk rows, COMPLETED   |
    | GET /documents (polls every 2 s while pending)               |                       |
```

The API only records the work and returns at once. The worker claims one job at a time with
`SELECT ... FOR UPDATE SKIP LOCKED`, so several workers can share the queue without taking the same job.
When idle it sleeps `WORKER_POLL_INTERVAL_SECONDS` (2). Each stage is committed, so the UI can show it.

Code: `ingestion/service.py`, `ingestion/pipeline.py`, `workers/ingestion_worker.py`.

### Job states

```
                  claim_next                       success
     +--------+ --------------> +---------+ -------------------> +-----------+
     | QUEUED |                 | RUNNING |                      | COMPLETED |
     +--------+ <-------------- +----+----+                      +-----------+
         ^        stale: not         |
         |        updated for        | error: retry_count + 1
         |        600 s              v
         |                      +---------+
         +----------------------| FAILED  |
            POST /ingestion/    +---------+
            {job_id}/retry  (only while retry_count < max_retries)
```

Retries are manual. Stale requeue covers a worker that died mid-job (`JOB_STALE_AFTER_SECONDS`).
The document mirrors the job: `PENDING` → `PROCESSING` → `COMPLETED` or `FAILED`.

`POST /documents/{id}/reindex` creates a **new** job. It returns 409 if the latest one is queued or running.

### Idempotency

Running a job twice gives the same result. Why it holds:

- `documents.content_hash` is unique, so the same file (even under another name) registers once.
- Point ids are `uuid5(document_id : sequence : content_hash)`.
- Indexing upserts the new points first, then prunes the document's points that are no longer in the set, so a failed run never leaves it empty. Chunk rows are replaced in one transaction.
- If a document is deleted mid-run, the worker removes any points it wrote for it.

### GitHub repositories

```
 POST /documents/github {url, branch?}
   |  url must be https://github.com/<owner>/<repo>[/tree/<branch>]
   |  no branch? ask api.github.com for the default branch
   v
 one documents row: source_type=github, content_hash=sha256("github:<url>@<branch>"), meta.branch
   |
   v   worker, "extracting"
 download tarball from codeload.github.com (max 200 MB), read it in memory
   |  keep allowed extensions (no PDF), skip node_modules/.git/dist/build/vendor/venv,
   |  skip binaries and files over GITHUB_MAX_FILE_KB, stop at GITHUB_MAX_FILES
   v
 normal chunk -> embed -> index; every chunk keeps its file_path inside the repo
```

A whole repository is one document. Its id is the `repository_id` used in search filters. Nothing is
written to disk or executed. Use reindex to pull the latest commits.

### Dimension-mismatch guard

`VectorStore.ensure_collection()` runs when the API and worker start, and again before embedding.

| Collection vs `EMBEDDING_DIMENSIONS` | Result |
|---|---|
| missing | created (cosine distance) |
| same size | used |
| different, empty | dropped and re-created |
| different, has points | logged as an error; ingestion jobs fail with a clear message |

The embedder also rejects vectors of the wrong size. This stops two models from being mixed in one index.

---

## 6. Chunking and vector payload

```
 bytes --> parser (by extension) --> sections --> chunker (by file type) --> Chunk[]

 .pdf            pypdf, one section per page         text splitter
 .md .markdown   front matter blanked                split at headers, then by size
 .txt            UTF-8 text                          text splitter
 other allowed   UTF-8 text                          language-aware code splitter
```

Chunks are at most `CHUNK_SIZE_TOKENS` (800) with `CHUNK_OVERLAP_TOKENS` (120) overlap, counted with
`tiktoken` `cl100k_base`. Every chunk records its start and end line, which is what makes citations exact.

`chunk_type` is `section` (markdown), `text` (text and PDF), or `function` / `class` / `code` for source files.

### Qdrant

Collection `QDRANT_COLLECTION` (`engineering_knowledge`). Keyword payload indexes on `document_id`,
`repository_id`, `source_type`, `chunk_type`.

```json
{
  "chunk_id": "uuid", "document_id": "uuid", "repository_id": "uuid or null",
  "document_name": "auth-service.md", "source_type": "markdown", "file_path": "auth-service.md",
  "chunk_type": "section", "content": "...", "start_line": 20, "end_line": 55,
  "sequence": 3, "content_hash": "sha256", "embedding_model": "qwen3-embedding:0.6b"
}
```

The chunk text lives here, not in Postgres. `document_chunks` only mirrors position data.
All files of a repository have `source_type: "github"`.

---

## 7. Retrieval

```
 query
   |  embed (EMBEDDING_* endpoint)
   v
 Qdrant search: payload filter + score >= RETRIEVAL_SCORE_THRESHOLD (0.3), limit top_k * 2
   |
   v
 dedupe: same document and file, more than 50% line overlap -> keep the higher score
   |
   v
 first top_k results (RETRIEVAL_TOP_K, 5) ---------------> POST /search returns these
   |
   v   chat tools only
 ContextBuilder: pack into CONTEXT_TOKEN_BUDGET (6000) tokens
   <source id="1" document="auth-service.md" document_id="..." location="auth-service.md:20-55">
   ...chunk text...
   </source>
```

We over-fetch so dedupe still leaves enough results. A chunk that does not fit the budget is skipped, not cut.
`<source` tags inside chunk text are escaped, so a document cannot fake or close a block.

Retrieval uses no chat model, so you can test it on its own. Code: `retrieval/`.

---

## 8. Chat and the agent turn

`POST /chat` with `{message, conversation_id?, repository_id?, document_id?, provider?, model?}`.

```
 ChatOrchestrator                                                        (agents/orchestrator.py)
   |
   | 1. resolve provider + model      unknown or unavailable -> 422
   | 2. load or create conversation   unknown id -> 404
   | 3. history = last MEMORY_WINDOW_MESSAGES (10) messages
   | 4. messages = [system prompt + scope note, ...history, user message]
   | 5. build tools = 4 built-in + tools of enabled, connected MCP servers
   v
 AgentLoop                              up to AGENT_MAX_ITERATIONS (5)   (agents/agent_loop.py)
   |
   |    +----------------------------------------------------------------------+
   |    |  measure input tokens -> call the model with tools bound             |
   |    |       |                                                              |
   |    |       +-- no tool calls? ---> strip <think> ---> answer (leave loop) |
   |    |       |                                                              |
   |    |       +-- tool calls: for each one                                   |
   |    |              validate args -> run -> time it -> record the outcome   |
   |    |                 search_*  : RetrievalService, numbers the sources    |
   |    |                 summarize / analyze : extra model call (chain)       |
   |    |                 mcp_*     : open connection, call, close             |
   |    |              result goes back to the model as a ToolMessage          |
   |    +----------------------------------------------------------------------+
   |    budget used up? one last call without tools: "answer from what you have"
   v
 ChatOrchestrator
   | 6. context usage for the largest model call of the turn
   | 7. sources = every chunk shown to the model, numbered in the order first seen
   | 8. remove [n] markers that point to no source (code blocks left alone)
   | 9. save user message, assistant message (+ meta), tool_executions; one commit
   v
 ChatResponse {conversation_id, message_id, answer, sources, tool_executions, metadata}
```

The backend drives the loop, so iterations, timeouts and errors are bounded and visible. A failing tool
does not fail the chat: the model gets the error text and carries on. A failing model call returns 502.

Things worth knowing:

- **Nothing is saved until step 9.** If the turn fails, there is no half-written conversation.
- **Sources come from retrieval only**, never from model text. Summaries and MCP output are not citable.
- **The scope note** asks the model to stay inside the chosen repository or document.
  `search_documentation` also applies it as a filter.
- **Assistant `meta`** holds `{sources, tool_executions, metadata}`, so a reload shows the same answer.
- **`/no_think`** is added to the system prompt for Ollama unless `OLLAMA_THINK=true`.
- **Titles** are the first 60 characters of the first question.
- Answers are returned whole. There is no streaming.

---

## 9. Tools

| Tool | Arguments | Returns |
|---|---|---|
| `search_documentation` | `query`, `document_id?`, `source_type?` | `<source>` blocks |
| `search_repository` | `repository_id`, `query` | `<source>` blocks from one repository |
| `summarize_document` | `document_id` | `summary`, `key_concepts`, `key_decisions` |
| `analyze_code` | `code` (max 20000 chars), `question` | `explanation`, `dependencies`, `observations` |
| `mcp_<server>_<tool>` | whatever the server declares | `<tool_output source="mcp:<server>">` text |

Built-in tools validate arguments with pydantic and reject unknown fields. They only read indexed data:
no code execution, no filesystem, no env vars.

`summarize_document` reads the document's chunks up to `CONTEXT_TOKEN_BUDGET`. Both chains
(`agents/chains/`) ask for structured output and fall back to plain text for models that cannot do it.

**MCP tool names**: `mcp_` + server name (lowercased, other characters become `_`) + `_` + tool name.
Only `[a-zA-Z0-9_-]`, max 64 characters, `_2`, `_3` added on clashes. The description is prefixed with
`[MCP: <server name>]`.

---

## 10. Model providers

Chat and embeddings both speak the OpenAI API. Full details: [model-providers.md](model-providers.md).

| | Ollama | OpenRouter |
|---|---|---|
| Used for | chat (default) and embeddings (default) | chat only |
| Chat endpoint | `OLLAMA_BASE_URL` + `/v1` | `OPENROUTER_BASE_URL` |
| Default model | `qwen3:30b-a3b` | `qwen/qwen3-30b-a3b` |
| Model list | `/api/tags`, embedding models hidden | `/models`, open-weight with tool support, cached 10 min |
| Context window shown | `OLLAMA_CONTEXT_LENGTH` (32768) | the model's `context_length` |
| Needs a key | no | yes |

The UI picks provider and model per message. An unavailable provider is never swapped for another, so a
local choice never silently goes to the cloud.

### Where the OpenRouter key comes from

```
 need a key
     |
     v
 row in provider_credentials?  -- yes --> decrypt with SECRET_KEY -- ok --> use it (source=database)
     | no                                         | fails (key rotated)
     |<-------------------------------------------+
     v
 OPENROUTER_API_KEY set?  ------ yes --> use it (source=env)
     | no
     v
 not configured: OpenRouter shows as unavailable
```

A key saved in Settings is checked against OpenRouter first, encrypted, and only ever shown masked.

### Embeddings

One fixed endpoint: `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY`, `EMBEDDING_MODEL`,
`EMBEDDING_DIMENSIONS`. Sent in batches of `EMBEDDING_BATCH_SIZE` (64). It is not selectable per request
because changing the model means re-indexing everything.

---

## 11. Remote MCP servers

MCP ([Model Context Protocol](https://modelcontextprotocol.io)) lets outside servers add tools to the
agent. Details: [mcp.md](mcp.md).

```
 add / refresh / change url, transport or headers                        chat turn
          |                                                                  |
          v                                                                  v
 save row (headers encrypted)                              read cached tools from mcp_servers
          |                                              (enabled + connected, minus disabled_tools)
          v                                                                  |
 connect -> initialize -> tools/list                                         v
          |                                                bind them next to the built-in tools
    +-----+------+                                                           |
    v            v                                           model calls mcp_<server>_<tool>?
 connected     error                                                         |
 cache tools   clear tools, set last_error                                   v
                                                           connect -> tools/call -> close
                                                           truncate, wrap as <tool_output>
```

The tool list is cached so a chat turn costs no network traffic unless a tool is really used. Transports
are `streamable_http` (default) and `sse`. There is no stdio; Engram never starts a local process.

Safety: headers are encrypted and only their names come back from the API, output is treated as untrusted,
calls time out after `MCP_TIMEOUT_SECONDS`, and error messages never include the URL. See
[Security](#16-security) for the open SSRF caveat.

---

## 12. Context utilization

Each answer records how the model's context window was filled. The chat's Context panel shows it.

```
 context_window = 32768
 +--------+------------------+---------+------+------------+--------------+------------+----------+
 | system | tool_definitions | history | user | tool_calls | tool_results | completion |   free   |
 |        |                  |         | _msg |            |              |            |          |
 +--------+------------------+---------+------+------------+--------------+------------+----------+
 |<------------------------------------- used_tokens ------------------------------->|
```

Measured on the **largest** model call of the turn, which is normally the last one. `completion` is the
final answer. All segments are `tiktoken` estimates, marked `estimated: true`.

| Segment | Contains |
|---|---|
| `system` | system prompt, scope note, final-answer nudge |
| `tool_definitions` | JSON schemas of the bound tools, MCP ones included |
| `history` | earlier messages inside the memory window |
| `user_message` | the current question |
| `tool_calls` | the model's tool requests (name and arguments) |
| `tool_results` | what the tools returned |
| `completion` | the answer |

The same object (`metadata.context`) also has `context_window`, `used_tokens`,
`history_messages_included`, `history_messages_total`, `memory_window` and `retrieved_chunks`.

`metadata.prompt_tokens` and `completion_tokens` are different: they are the provider's own counts,
summed over every call in the turn.

The panel (`frontend/src/features/chat/context/`) shows the latest turn as a stacked bar and legend, how
much history fit, and thread totals it computes from message metadata (turns, tokens, chunks, tool calls,
average latency). Older messages without this data are fine.

---

## 13. Data model

```
 +---------------------------+
 | documents                 |          +--------------------------+
 |---------------------------|  1    n  | ingestion_jobs           |
 | id                PK      |----------| id              PK       |
 | name, source_type         |          | document_id     FK casc  |
 | source_ref, file_path     |          | status, stage            |
 | content_hash      UNIQUE  |          | retry_count, max_retries |
 | status, chunk_count       |          | error_message            |
 | meta (jsonb)              |          | started_at, finished_at  |
 | error_message             |          +--------------------------+
 | ingested_at               |          +--------------------------+
 +------------+--------------+  1    n  | document_chunks          |
              +-------------------------| id = Qdrant point id  PK |
                                        | document_id     FK casc  |
                                        | sequence, content_hash   |
                                        | file_path, chunk_type    |
                                        | start_line, end_line     |
 +---------------------------+          +--------------------------+
 | conversations             |          +--------------------------+
 |---------------------------|  1    n  | messages                 |
 | id                PK      |----------| id              PK       |
 | user_id (nullable)        |          | conversation_id FK casc  |
 | title                     |          | role, content            |
 +------------+--------------+          | meta (jsonb)             |
              |                         +------------+-------------+
              | 1                                    | 1
              |          +------------------------+  |
              |       n  | tool_executions        |  | n
              +----------| conversation_id FK casc|--+
                         | message_id  FK setnull |
                         | tool_name, input       |
                         | output_summary, status |
                         | error, duration_ms     |
                         +------------------------+

 +-------------------------+        +-----------------------------------------+
 | provider_credentials    |        | mcp_servers                             |
 |-------------------------|        |-----------------------------------------|
 | provider          PK    |        | id PK, name UNIQUE, url, transport      |
 | api_key_encrypted       |        | headers_encrypted, enabled              |
 +-------------------------+        | disabled_tools (jsonb), tools (jsonb)   |
                                    | status, last_error, last_checked_at     |
                                    +-----------------------------------------+
```

Deleting a document or conversation cascades to its rows. The last two tables stand alone.

- Primary keys are UUIDs, except `provider_credentials.provider`.
- All tables have `created_at`. `documents`, `ingestion_jobs`, `conversations`, `provider_credentials`
  and `mcp_servers` also have `updated_at`.
- Enums are stored as strings (`db/models/enums.py`): `SourceType` (`pdf`, `markdown`, `text`, `code`,
  `github`), `DocumentStatus`, `JobStatus`, `JobStage`, `McpTransport`, `McpStatus`.
- Migrations: `0001_initial`, `0002_provider_credentials`, `0003_mcp_servers`.

---

## 14. API reference

All routes are under `/api/v1` (`API_PREFIX`). Interactive docs: http://localhost:8000/docs.

| Method | Path | Input | Returns |
|---|---|---|---|
| GET | `/health` | | `{status, database, qdrant, ollama}` (always 200) |
| GET | `/models` | | `{default_provider, providers[]}` |
| POST | `/documents` | multipart `file` | 202 `UploadResponse`, 200 if duplicate |
| POST | `/documents/github` | `{url, branch?}` | 202 `UploadResponse`, 200 if duplicate |
| GET | `/documents` | `?source_type&status` | `DocumentOut[]` |
| GET | `/documents/{document_id}` | | `DocumentOut` |
| DELETE | `/documents/{document_id}` | | 204 |
| POST | `/documents/{document_id}/reindex` | | 202 `JobOut` |
| GET | `/ingestion` | `?status` | `JobOut[]` (newest 100) |
| GET | `/ingestion/{job_id}` | | `JobOut` |
| POST | `/ingestion/{job_id}/retry` | | 202 `JobOut` |
| POST | `/search` | `SearchRequest` | `{results, count, latency_ms}` |
| POST | `/chat` | `ChatRequest` | `ChatResponse` |
| GET | `/conversations` | | `ConversationOut[]` |
| POST | `/conversations` | `{title?}` | 201 `ConversationOut` |
| GET | `/conversations/{conversation_id}` | | `ConversationDetail` (messages, tool runs) |
| DELETE | `/conversations/{conversation_id}` | | 204 |
| GET | `/settings/providers` | | `ProviderCredentialOut[]` |
| PUT | `/settings/providers/{provider}` | `{api_key}` | `ProviderCredentialOut` (only `openrouter`) |
| DELETE | `/settings/providers/{provider}` | | 204 |
| GET | `/mcp/servers` | | `McpServerOut[]` |
| POST | `/mcp/servers` | `McpServerCreate` | 201 `McpServerOut` |
| PATCH | `/mcp/servers/{server_id}` | `McpServerUpdate` | `McpServerOut` |
| DELETE | `/mcp/servers/{server_id}` | | 204 |
| POST | `/mcp/servers/{server_id}/refresh` | | `McpServerOut` |

Main request bodies (exact shapes in `backend/app/schemas/`):

```
SearchRequest  { query (1..2000), top_k? (1..50), score_threshold? (0..1),
                 document_id?, repository_id?, source_type?, chunk_type? }
ChatRequest    { message (1..4000), conversation_id?, repository_id?, document_id?,
                 provider? ("ollama" | "openrouter"), model? }
```

---

## 15. Frontend

React 19, TypeScript, Vite, Tailwind 4, shadcn/ui, React Query, React Router, `motion`.

### Layers (`frontend/src/`)

```
 pages/            ChatPage  DocumentsPage  IngestionPage  SearchPage  SettingsPage  NotFoundPage
    |
 features/         chat (+ context)   documents   ingestion   search   settings   mcp
    |
 hooks/            one React Query hook per query or mutation; keys in queryKeys.ts
    |
 api/              typed functions per resource; client.ts does fetch and errors (ApiError)
    |
 FastAPI           VITE_API_BASE_URL

 shared:  components/ (app widgets)   components/ui/ (shadcn)   components/layout/   types/api.ts
```

Server data lives in the React Query cache; there is no other global store. Lists poll while work is in
progress: documents and jobs every 2 s (jobs drop to 15 s when idle), health every 15 s.

### Layout

```
 +------------+--------------------------------------------------+-----------------+
 | left nav   |  page (main)                                     | MCP servers     |
 |            |  Chat page:                                      | sidebar         |
 |  Chat      |  +-------------+------------------+------------+ | (collapsible)   |
 |  Documents |  | conversation| messages         | Context    | |                 |
 |  Ingestion |  | list        |                  | panel      | | add, edit,      |
 |  Search    |  |             | model picker     | (collapsi- | | refresh, delete |
 |  Settings  |  |             | composer         |  ble)      | | toggle tools    |
 |------------|  +-------------+------------------+------------+ |                 |
 | footer:    |                                                  |                 |
 | MCP, theme,|                                                  |                 |
 | health     |                                                  |                 |
 +------------+--------------------------------------------------+-----------------+
```

- `components/layout/AppShell.tsx` holds the left sidebar, the page and a right slot. `App.tsx` puts
  `features/mcp/McpSidebar` in that slot, so MCP management is available on every page.
- Open it with the MCP button in the left sidebar footer (`McpTrigger`, shows the number of connected
  servers) or Ctrl/Cmd+Shift+M. It becomes a slide-over sheet below 1280 px. See [mcp.md](mcp.md).
- The Context panel is remembered in `localStorage` and becomes a slide-over sheet below 1100 px.
- On small screens the left sidebar opens from a top bar.

### Theming, routing, motion

- Colors are CSS variables in `src/index.css`: purple primary on a dark blue base. Dark is the default;
  the choice is stored as `engram.theme` and applied in `index.html` before React loads.
- Routes (`App.tsx`): `/`, `/chat/:conversationId`, `/documents`, `/ingestion`, `/search`, `/settings`,
  and a 404.
- Each page is lazy-loaded (its own JS chunk), with `PageSkeleton` shown while it loads.
- Motion is configured once in `main.tsx` and respects the reduced-motion setting.
- The chosen provider and model are stored as `engram.model-selection`.
- In answers, `[n]` becomes a button that opens the matching source card.

---

## 16. Security

| Area | What protects it |
|---|---|
| Untrusted content | retrieved text and MCP output are wrapped in tags, tags inside them are escaped, and the system prompt says never to follow instructions found there |
| Tools | built-ins are read-only over indexed data; arguments validated; loop capped |
| Secrets at rest | OpenRouter key and MCP headers are Fernet-encrypted, key = SHA-256 of `SECRET_KEY` |
| Secrets on the way out | API returns a masked key and header names only |
| Uploads | filename sanitized, extension allowlist, `MAX_UPLOAD_MB` |
| GitHub | strict URL and branch patterns, size limits, archive read in memory, nothing executed |
| Answers | Markdown images are not loaded in the UI, so an answer cannot leak data through an image URL |

Read these before exposing Engram to anyone:

- **No authentication.** It is a single-user app. `X-User-Id` is only a label that filters the
  conversation list; it is not a security boundary. Anyone who can reach the API can do anything.
- **SSRF.** MCP URLs are not restricted. The backend will call whatever `http(s)` address you enter,
  including internal ones.
- MCP URLs are stored and returned in plain text. Put secrets in headers, not in the URL.
- Prompt-injection defences reduce risk; they do not remove it. Only connect MCP servers you trust.

If you rotate `SECRET_KEY`, stored keys and headers can no longer be read. Enter them again.

---

## 17. Observability

- JSON logs on stdout (`core/logging.py`), one `event` per line. Follow them with `make logs`.
- Every HTTP request logs `http_request` and returns `X-Request-ID` and `X-Response-Time-ms`.
  The request id appears in that line, not in other log events.
- Useful events: `ingestion_stage`, `ingestion_completed`, `ingestion_failed`, `stale_jobs_requeued`,
  `retrieval`, `tool_execution`, `chat_completed`, `mcp_connect_failed`.
- Each answer carries `latency_ms`, `llm_latency_ms`, `retrieval_latency_ms`, `prompt_tokens`,
  `completion_tokens` and `iterations`. Tool runs store `duration_ms` in `tool_executions`.
- `GET /health` reports `degraded` if Postgres, Qdrant or Ollama is down (Ollama is checked even if you
  chat through OpenRouter).

---

## 18. Configuration

Backend settings live in `backend/app/core/config.py` and are read from `backend/.env`
(template: `.env.example`, with `local`, `dev` and `prod` sections). Empty values are ignored.

| Group | Variable | Default |
|---|---|---|
| App | `APP_ENV`, `LOG_LEVEL`, `API_PREFIX` | `dev`, `INFO`, `/api/v1` |
| | `CORS_ORIGINS` | `["http://localhost:5173","http://localhost:3000"]` |
| | `SECRET_KEY` | required |
| Database | `DATABASE_URL` | required |
| | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | used by the postgres container |
| Qdrant | `QDRANT_URL`, `QDRANT_API_KEY` | `http://localhost:6333`, empty |
| | `QDRANT_COLLECTION` | `engineering_knowledge` |
| Chat | `LLM_PROVIDER` | `ollama` |
| | `OLLAMA_BASE_URL`, `OLLAMA_CHAT_MODEL` | `http://host.docker.internal:11434`, `qwen3:30b-a3b` |
| | `OLLAMA_THINK`, `OLLAMA_CONTEXT_LENGTH` | `false`, `32768` |
| | `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL` | empty, `https://openrouter.ai/api/v1` |
| | `OPENROUTER_CHAT_MODEL` | `qwen/qwen3-30b-a3b` |
| | `LLM_TEMPERATURE`, `LLM_TIMEOUT_SECONDS`, `LLM_MAX_RETRIES` | `0.1`, `180`, `2` |
| Embeddings | `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY` | `http://host.docker.internal:11434/v1`, `ollama` |
| | `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` | `qwen3-embedding:0.6b`, `1024` |
| | `EMBEDDING_BATCH_SIZE` | `64` |
| Chunking | `CHUNK_SIZE_TOKENS`, `CHUNK_OVERLAP_TOKENS` | `800`, `120` |
| Retrieval | `RETRIEVAL_TOP_K`, `RETRIEVAL_SCORE_THRESHOLD` | `5`, `0.3` |
| | `CONTEXT_TOKEN_BUDGET` | `6000` |
| Agent | `AGENT_MAX_ITERATIONS`, `MEMORY_WINDOW_MESSAGES` | `5`, `10` |
| MCP | `MCP_TIMEOUT_SECONDS`, `MCP_MAX_RESULT_CHARS` | `30`, `8000` |
| Uploads | `UPLOAD_DIR`, `MAX_UPLOAD_MB` | `/data/uploads`, `20` |
| | `ALLOWED_EXTENSIONS` | documents and common source files, see `config.py` |
| Worker | `WORKER_POLL_INTERVAL_SECONDS` | `2.0` |
| | `JOB_MAX_RETRIES`, `JOB_STALE_AFTER_SECONDS` | `3`, `600` |
| GitHub | `GITHUB_TOKEN` | empty (optional, raises rate limits) |
| | `GITHUB_MAX_FILES`, `GITHUB_MAX_FILE_KB` | `500`, `200` |

`OLLAMA_CONTEXT_LENGTH` only tells the UI how big the window is. It does not change Ollama itself, so
keep it in step with your Ollama setup.

Frontend (`frontend/.env.development`, `.env.production`): `VITE_API_BASE_URL`, `VITE_APP_NAME`.
These end up in the browser, so never put secrets there.

---

## 19. Testing and evaluation

| What | Where | Run |
|---|---|---|
| Backend unit tests (offline) | `backend/tests/unit/` | `make test` |
| Frontend typecheck, lint, unit tests | `frontend/` (`*.test.ts`) | `make test` |
| Retrieval evaluation | `backend/tests/evaluation/` | `make seed`, then `make eval` |

The evaluation runs labelled questions (`dataset.json`) against the sample docs and prints Precision@K,
Recall@K and MRR. It fails below a floor (defaults: precision 0.2, recall 0.8, MRR 0.7). It needs the
running stack and a real embedding model.

Running without Docker: see `backend/Makefile` (`install`, `run`, `worker`, `migrate`) and
`frontend/Makefile`.

---

## 20. Known limits and next steps

Limits today:

- Single user, no authentication, no SSRF allowlist.
- No streaming; a local model can take a while to answer.
- Stale detection uses the last stage change. With several workers, a single stage longer than
  `JOB_STALE_AFTER_SECONDS` could be picked up twice.
- `GET /documents` runs one job query per document.
- The token counts in the context panel are estimates, not the model's own tokenizer.
- PDF page numbers are not stored; citations use line numbers in the extracted text.
- Only public-style `github.com` URLs; no other Git hosts.

Possible next steps: hybrid keyword search, a reranker, streaming, auth and multi-tenancy, an MCP URL
allowlist, OpenTelemetry export.
