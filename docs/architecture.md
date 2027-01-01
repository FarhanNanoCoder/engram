# Engram architecture

For the end-to-end flow of an upload and a chat message, see [pipeline.md](pipeline.md).

A guide to how Engram works, part by part. The code is the source of truth; paths point you to it.
Product requirements live in [prd.md](prd.md). Deep dives: [streaming chat](streaming.md),
[model providers](model-providers.md) and [MCP servers](mcp.md).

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

PostgreSQL holds facts (documents, jobs, chats and their memory). Qdrant holds vectors and chunk text,
plus a text-free index of older chat messages.

---

## 2. System overview

```
                        +----------------------------+
                        |          Browser           |
                        +-------------+--------------+
                                      | HTTP, REST /api/v1 (chat: SSE)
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
                           |          |           |      |    +--------------------------+
                           |          |           |      |    +--------------------------+
                           |          |           |      +--->|  GitHub (git refs)       |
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
The API and the worker never talk to each other; the `ingestion_jobs` table is their queue. The API also
calls GitHub when you register a repository, to find or check the branch.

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
`--reload` when `APP_ENV` is `dev` or `local`. The Postgres health check connects over TCP
(`-h 127.0.0.1`), so it does not pass while the database is still initialising.

The Postgres host port is `5433` to avoid clashing with a local install. Override with `POSTGRES_HOST_PORT`.

### Dev and prod

| | dev (`make dev`) | prod (`make prod`) |
|---|---|---|
| Compose files | `docker-compose.yml` | plus `docker-compose.prod.yml` |
| Frontend | Vite, hot reload, `:5173` | nginx serving the build, `:3000` |
| Backend code | bind-mounted `./backend` | baked into the image |
| Published ports | 5173, 8000, 6333, 5433 | 3000 only |
| Bound to | `127.0.0.1` | `127.0.0.1` |
| `APP_ENV` | from `backend/.env` | forced to `prod` (no reload) |
| Python deps | `requirements-dev.txt` | `requirements.txt` |
| Restart policy | none | `unless-stopped` |

Both read `backend/.env`. Use its `prod` section for a real deployment, and add your domain to both
`ALLOWED_HOSTS` and `CORS_ORIGINS`. Ports are bound to this machine only, so a public deployment needs
a proxy in front.

### nginx (prod)

```
 request
   |
   +-- /api/v1/chat/stream --> backend:8000   no buffering, no cache, HTTP/1.1
   +-- /api/*     --> backend:8000   (name looked up again every 10 s, so a new container is found)
   +-- /assets/*  --> file or 404    Cache-Control: public, max-age=31536000, immutable
   +-- the rest   --> file or index.html                        Cache-Control: no-cache
```

The chat stream has its own `location`. With buffering on, nginx would hold the events back and the
answer would arrive in one lump. Both API locations allow 600 s between two reads; the stream sends a
ping every 15 s, so a slow model does not trip it.

Built asset names change with their content, so they can be cached for a year. `index.html` is always
rechecked. Every response also gets `nosniff`, `X-Frame-Options: DENY` and a referrer policy.

### Make targets (root `Makefile`)

| Target | What it does |
|---|---|
| `make setup` | create `backend/.env` with a random `SECRET_KEY` (only if missing) |
| `make models` | `ollama pull` the embedding, chat, title and memory models |
| `make ollama` | check Ollama is installed, start it if needed, wait until it answers |
| `make dev` | setup, ollama, build and start in the background (fresh anonymous volumes), wait, print URLs |
| `make stop` | stop dev and prod stacks and orphans, a Vite started from `frontend/`, unload local models |
| `make ollama-stop` | unload every loaded model and quit Ollama |
| `make logs` / `make ps` / `make restart` | follow logs / status / restart api and worker |
| `make migrate` | `alembic upgrade head` |
| `make seed` | upload the sample docs in `backend/tests/fixtures/docs` |
| `make eval` | retrieval evaluation |
| `make eval-memory` | thread memory evaluation |
| `make test` | backend unit tests, then frontend typecheck, lint and tests, all in Docker |
| `make prod` / `make prod-down` | production stack |
| `make clean` | stop and delete volumes (all data) |

`make ollama` passes `OLLAMA_CONTEXT_LENGTH` and `OLLAMA_KEEP_ALIVE` from `backend/.env` to the Ollama it starts. An Ollama
that is already running keeps its own setting. On Linux, containers reach Ollama only if it was started
with `OLLAMA_HOST=0.0.0.0`.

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
| `api/` | routes, `dependencies.py`, `middleware.py` (request id, latency, origin check, body limit; all plain ASGI, so streams and disconnects pass through) |
| `schemas/` | request and response models |
| `core/` | `config`, `logging`, `exceptions`, `crypto`, `tokens`, `text`, `observability` |
| `db/` | `session.py`, `models/`, `repositories/`, `migrations/` |
| `ingestion/` | `service` (register, retry, delete), `pipeline`, `parsers/`, `chunkers/`, `embedding`, `sources` (GitHub) |
| `retrieval/` | `vector_store` (Qdrant), `conversation_index` (vectors of chat messages), `retriever` (dedupe), `service`, `context` (builds `<source>` blocks) |
| `agents/` | `orchestrator`, `agent_loop`, `budget`, `tools/`, `chains/`, `providers/`, prompts, `memory` (what a turn sends), `memory_update`, `background_models`, citations, `titles`, `think`, `context_usage`, `llm`, `events` (live events and trace) |
| `mcp/` | `client`, `service`, `oauth`, `naming`, `headers`, `results` |
| `workers/` | `ingestion_worker` |

### Conventions

- Everything is async (SQLAlchemy + asyncpg, httpx, `AsyncQdrantClient`).
- Repositories only `flush()`. Services (and the few direct routes) `commit()`. Slow work (the model, MCP)
  runs with no session open.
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
    |                |    yes: 200, duplicate=true (unless FAILED: new job, 202)           |
    |                | no: documents (PENDING)    |                |                       |
    |                |     + job (QUEUED), file ->|                |                       |
    |<--- 202 -------|                            |                |                       |
    |                |                            |<-- requeue ----|                       |
    |                |                            |    stale jobs  |                       |
    |                |                            |<-- claim ------|                       |
    |                |                            |    SKIP LOCKED |                       |
    |                |                            |                | extracting (parse)    |
    |                |                            |                | chunking              |
    |                |                            |                | embedding: per batch, |
    |                |                            |                |  embed and upsert --->|
    |                |                            |                | indexing: prune ----->|
    |                |                            |<-- finalizing: chunk rows, COMPLETED   |
    | GET /documents (polls every 2 s while pending)               |                       |
```

The API only records the work and returns at once. The worker claims one job at a time with
`SELECT ... FOR UPDATE SKIP LOCKED`, so several workers can share the queue without taking the same job.
When idle it sleeps `WORKER_POLL_INTERVAL_SECONDS` (2). Each stage is committed, so the UI can show it.

Two caps stop a huge file from taking over: `MAX_EXTRACTED_CHARS` (5,000,000) and
`MAX_CHUNKS_PER_DOCUMENT` (5000). Over either one, the job fails with a clear message.

Code: `ingestion/service.py`, `ingestion/pipeline.py`, `workers/ingestion_worker.py`.

### Job states

```
                         claim_next                        success
            +--------+ ----------------> +---------+ -------------------> +-----------+
  new job ->| QUEUED |                   | RUNNING |                      | COMPLETED |
            +--------+ <---------------- +----+----+                      +-----------+
              ^    ^     SIGTERM: no count    |
              |    |     stale: count + 1     | error: count + 1
              |    |                          | stale and count reached max
              |    |                          v
              |    |                     +---------+
              |    +---------------------| FAILED  |
              |   POST /ingestion/       +----+----+
              |   {job_id}/retry              |
              |   (only while count < max)    |
              +-------------------------------+
                  re-upload or reindex: a NEW job, count starts at 0
```

"count" is `retry_count`; "max" is `max_retries` (`JOB_MAX_RETRIES`, 3).

- **Errors** fail the job. Retrying is manual.
- **Stale** means a `RUNNING` job not updated for `JOB_STALE_AFTER_SECONDS` (600): its worker died. It
  counts as an attempt. At the limit the job fails with
  "Worker stopped while processing (attempt limit reached)".
- **SIGTERM** (for example `make stop`) puts the running job back in the queue without counting it.
- **Failed documents**: uploading or registering the same thing again queues a new job and replies
  `duplicate=false`.

The document mirrors the job: `PENDING` → `PROCESSING` → `COMPLETED` or `FAILED`.

`POST /documents/{id}/reindex` creates a **new** job. It returns 409 if the latest one is queued or running.

### Idempotency

Running a job twice gives the same result. Why it holds:

- `documents.content_hash` is unique, so the same file (even under another name) registers once.
- Point ids are `uuid5(document_id : sequence : content_hash)`.
- New points are upserted batch by batch. Old ones are pruned only after every batch succeeded, so a failed
  run never leaves a document empty. Chunk rows are replaced in one transaction.
- A failed first-time ingestion (never indexed before) drops whatever points it wrote, so partial
  documents never show up in search.
- Delete removes the database row first, then the vectors, then the uploaded file.
- If a document is deleted mid-run, the worker removes any points it wrote for it.

### GitHub repositories

```
 POST /documents/github {url, branch?}
   |  url must be https://github.com/<owner>/<repo>[/tree/<branch>[/<path>]]
   v
 find the branch (github.com/<repo>.git/info/refs, no REST API rate limit)
   |  branch given       -> check it exists
   |  /tree/... in url   -> longest existing branch prefix; the rest is a path filter
   |  neither            -> the default branch
   |  no such branch     -> 422
   v
 one documents row: source_type=github, content_hash=sha256("github:<url>@<branch>[:<path>]")
   |
   v   worker, "extracting"
 download tarball from codeload.github.com (max 200 MB), read it in memory
   |  keep allowed extensions (no PDF), skip node_modules/.git/dist/build/vendor/venv,
   |  keep only <path> if set, skip binaries and files over GITHUB_MAX_FILE_KB,
   |  stop at GITHUB_MAX_FILES
   v
 normal chunk -> embed -> index; every chunk keeps its file_path inside the repo
```

A whole repository (or one folder of it, as a separate document) is one document. Its id is the
`repository_id` used in search filters. Nothing is written to disk or executed. Use reindex to pull the
latest commits. If the file limit cut some files off, `meta` records
`{truncated: true, files_indexed, files_total}` and the UI shows a Truncated badge.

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
`repository_id`, `source_type`, `content_kind`, `chunk_type`,
`embedding_model`.

```json
{
  "chunk_id": "uuid", "document_id": "uuid", "repository_id": "uuid or null",
  "document_name": "auth-service.md", "source_type": "markdown", "content_kind": "markdown",
  "file_path": "auth-service.md",
  "chunk_type": "section", "content": "...", "start_line": 20, "end_line": 55,
  "sequence": 3, "content_hash": "sha256", "embedding_model": "qwen3-embedding:0.6b"
}
```

The chunk text lives here, not in Postgres. `document_chunks` only mirrors position data.
All files of a repository have `source_type: "github"`. `content_kind` says what each file really is, so
filtering on `source_type=code` also finds code from repositories. Repositories indexed before this field
existed need a reindex.

A second collection, `conversation_messages`, indexes older chat messages for
[recall](pipeline.md#thread-memory). Cosine, vectors and int8 quantization both on disk, a keyword index
on `conversation_id`. The payload is `{conversation_id, message_id, role, created_at, chunk}`: **no
text**, which is read from Postgres by id. It is created on first use.

---

## 7. Retrieval

```
 query
   |  embed (EMBEDDING_* endpoint)
   v
 Qdrant search: payload filter (always embedding_model = EMBEDDING_MODEL)
   |            + score >= RETRIEVAL_SCORE_THRESHOLD (0.3), limit top_k * 2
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

Vectors from different models cannot be compared, so search only sees points made by the current
`EMBEDDING_MODEL`. Change the model and old documents are hidden until you reindex them. Startup logs
`embedding_model_changed` as a warning.

Retrieval uses no chat model, so you can test it on its own. Code: `retrieval/`.

---

## 8. Chat and the agent turn

Two routes run the same turn. Both take
`{message, conversation_id?, repository_id?, document_id?, provider?, model?, retry_message_id?}`.
With `retry_message_id`, an earlier answer is regenerated in place and `message` is not needed
([retry](streaming.md#retry-a-response)).

- `POST /chat/stream` sends progress as it happens (Server-Sent Events). The web UI uses this one.
- `POST /chat` returns one `ChatResponse` at the end.

Event shapes are in [streaming.md](streaming.md).

```
 Browser                 API / Orchestrator             Agent loop              LLM / tools
    |                            |                           |                       |
    |-- POST /chat/stream ------>|                           |                       |
    |   fetch + ReadableStream   | PHASE 1: prepare          |                       |
    |                            |  provider, model, window, tools?                  |
    |                            |  memory, recall, tail, MCP tool list              |
    |                            |  new chat: create and commit it                   |
    |<== start ==================|                           |                       |
    |                            | PHASE 2: run (no database session held)           |
    |                            |-------------------------->|-- astream ----------->|
    |<== thinking ===========================================|<- reasoning deltas ---|
    |<== answer =============================================|<- text deltas --------|
    |<== answer_reset =======================================|<- it asked for a tool-|
    |<== tool_start =========================================|                       |
    |                            |                           |-- run the tool ------>|
    |<== tool_end ===========================================|<- result -------------|
    |<== artifact ===========================================|  (it wrote an artifact)
    |                            |                           |  ... next LLM call    |
    |                            |<-- final answer ----------|                       |
    |                            | PHASE 3: save messages + tool runs, one commit    |
    |<== done {response} ========|                           |                       |
    |                            | background: title, thread memory update           |
```

`---` is a call, `===` is an event on the open response. Events pass through a `TurnRecorder`
(`agents/events.py`). It sends each one and also keeps the **trace**: the ordered list of thinking
blocks and tool steps. `POST /chat` runs the same code with a recorder that sends nothing.

A problem before `start` (bad model, unknown chat) or later in the run arrives as an `error` event
with a status code, because the HTTP status is already 200. Invalid request bodies still get a normal
HTTP error. An idle stream sends `: ping` every 15 s. Code: `api/routes/chat.py`,
`agents/orchestrator.py`.

```
 messages = [system prompt + scope note, thread memory, recalled messages, ...history, user message]
   |
   +-- model has no tool support? --> run search_documentation once --> one LLM call, no tools
   |
   v
 AgentLoop                              up to AGENT_MAX_ITERATIONS (5)   (agents/agent_loop.py)
   |    +----------------------------------------------------------------------+
   |    |  fit to the token budget -> measure -> stream the model              |
   |    |       |                                                              |
   |    |       +-- no tool calls? ---> strip <think> ---> answer (leave loop) |
   |    |       |                                                              |
   |    |       +-- tool calls: for each one                                   |
   |    |              tool_start -> validate -> run -> time it -> tool_end    |
   |    |                 search_*  : RetrievalService, numbers the sources    |
   |    |                 summarize / analyze : extra model call (chain)       |
   |    |                 mcp_*     : open connection, call, close             |
   |    |              result goes back to the model as a ToolMessage          |
   |    +----------------------------------------------------------------------+
   |    iterations used up? one last call without tools: "answer from what you have"
   v
 context usage, number the sources, remove [n] markers that point to nothing
```

The backend drives the loop, so iterations, timeouts and errors are bounded and visible. A failing tool
does not fail the chat: the model gets the error text and carries on. A failing model call returns 502
(or an `error` event). Models without tool support (only custom OpenRouter models can be) get the
search results written into the question instead.

### Stop and disconnect

```
 Stop button / Esc / tab closed
        |
        v
 browser aborts the fetch --> server sees the client has gone
        |
        +-- already saving?  --> let it finish (saved as a normal turn)
        |
        +-- otherwise        --> cancel the LLM call or tool
                 |
                 +-- stopped before the run began --> nothing about the turn is saved
                 +-- stopped during the run       --> save question + partial answer + trace,
                                                      meta.stopped = true
```

The turn runs in its own task with its own database session, so it can still save after the request is
gone. A tool that was running is marked `failed` with "Stopped". A stopped turn with no answer text is
saved as `_(stopped)_`. If a turn fails and this turn had just created the conversation, the empty
conversation is deleted.

### Token budget (`agents/budget.py`)

Before **every** model call the input is trimmed to fit.

```
 budget = context window - COMPLETION_RESERVE_TOKENS (2048), but never less than half the window

 too big?  1. drop the oldest history messages
 still?    2. cut the largest tool results (marked "[truncated to fit the context window]")
 never cut: system messages (prompt, thread memory, recalled), current question
```

If the window of a model is unknown, `CONTEXT_DEFAULT_TOKENS` (32768) is used. Trimming only changes
what is sent. Saved chats stay whole.

What goes into the history before trimming is decided by `agents/memory.py`: a verbatim tail sized by
`HISTORY_TAIL_RATIO`, messages not yet folded into memory, the thread memory block and recalled older
messages. Messages not yet folded are capped at the newest `MEMORY_WINDOW_MESSAGES` (40). A memory block
over its 20% share loses the assistant's facts first, then the longest, then the oldest. The full picture
is in [pipeline.md](pipeline.md#thread-memory).

Things worth knowing:

- **Messages are saved only in phase 3** (or on Stop). A failed turn leaves no half-written messages.
  A streaming turn does create a new conversation up front, and removes it again if the turn fails.
- **Sources come from retrieval only**, never from model text. Summaries and MCP output are not citable.
- **Citation cleanup** removes only citation-shaped markers. `items[0]` stays, and so does anything in
  code (backtick or `~~~` fences, indented blocks, inline code). Old `[n]` markers are removed from
  history before it is sent, so they cannot be reused.
- **The request scope** (`repository_id`, `document_id`) is told to the model and also enforced in the tools.
- **Assistant `meta`** holds `{sources, tool_executions, metadata, trace, stopped, artifacts}`, so a reload shows the
  same answer, thinking and steps.
- **Thinking** is shown and saved, but never sent back to the model. History is message text only.
- **`/no_think`** is added to the system prompt for Ollama unless `OLLAMA_THINK=true`.
- **Titles** start as the first 60 characters of the first question. After the first answer, a background
  task asks the title model for a 3 to 6 word title (`agents/titles.py`). If that fails, the
  placeholder stays.
- **Background tasks** run in the API process after the save: the title (first answer) and the
  [thread memory](pipeline.md#thread-memory) update (every turn, `agents/memory_update.py`). Neither runs
  for a stopped turn. Which model does them is set in Settings (`app_settings`), else by `TITLE_MODEL` and
  `MEMORY_PROVIDER` / `MEMORY_MODEL`. A local memory model is called on Ollama's native `/api/chat` with
  `num_ctx` `MEMORY_NUM_CTX` (8192) growing up to 32768. Its facts are filtered in code (length,
  assistant advice, duplicates, at most 60) and a code check appends lost values. If the model fails,
  `covers_until` does not move and the next turn retries.
- **Streamed text is a preview.** `done` carries the cleaned answer, and the UI swaps it in.

---

## 9. Tools

| Tool | Arguments | Returns |
|---|---|---|
| `search_documentation` | `query`, `document_id?`, `source_type?` | `<source>` blocks |
| `search_repository` | `repository_id`, `query` | `<source>` blocks from one repository |
| `summarize_document` | `document_id` | `summary`, `key_concepts`, `key_decisions` |
| `analyze_code` | `code` (max 20000 chars), `question` | `explanation`, `dependencies`, `observations` |
| `search_conversation` | `query`, `limit?` (1 to 10) | excerpts of earlier messages in this chat |
| `create_artifact` | `title` (max 200), `type` (`html`, `svg`, `mermaid`, `markdown`, `code`), `content`, `language?` | id and version 1 |
| `update_artifact` | `artifact_id`, `content` (complete), `title?` | id and new version |
| `get_artifact` | `artifact_id`, `version?` | the content |
| `mcp_<server>_<tool>` | whatever the server declares | `<tool_output source="mcp:<server>">` text |

Built-in tools validate arguments with pydantic and reject unknown fields. The search and analysis
tools only read indexed data, and the artifact tools only write the `artifacts` tables, for the current chat.
None runs code or touches the filesystem or env vars. `source_type` is an enum in the tool schema (`pdf`,
`markdown`, `text`, `code`, `github`).

The request scope is enforced on the server, whatever the model asks:

| Tool | With a scope set |
|---|---|
| `search_documentation` | scope is the filter; the model's `document_id` is ignored |
| `search_repository` | scope replaces or adds to the model's filter |
| `summarize_document` | any other document id is rejected |

`content` is limited to `ARTIFACT_MAX_BYTES` (500,000) and refused if it carries the truncation mark. The
flow is in [pipeline.md](pipeline.md#artifacts).

If filters the model chose itself find nothing, `search_documentation` searches once more without them
(the scope stays) and says so in the result.

`summarize_document` reads the document's chunks up to `CONTEXT_TOKEN_BUDGET`. Both chains
(`agents/chains/`) ask for structured output and fall back to plain text for models that cannot do it.

**MCP tool names**: `mcp_` + server name (lowercased, other characters become `_`) + `_` + tool name.
Only `[a-zA-Z0-9_-]`, max 64 characters, `_2`, `_3` added on clashes. The description is prefixed with
`[MCP: <server name>]`.

---

## 10. Model providers

Chat speaks the OpenAI API. Embeddings use Ollama's native API by default. Full details: [model-providers.md](model-providers.md).

| | Ollama | OpenRouter |
|---|---|---|
| Used for | chat (default) and embeddings (default) | chat only |
| Chat endpoint | `OLLAMA_BASE_URL` + `/v1` | `OPENROUTER_BASE_URL` |
| Default model | `qwen3:30b-a3b` | `qwen/qwen3-30b-a3b` |
| Model list | `/api/tags`, embedding models hidden | your added models, then open-weight ones with tool support; cached 10 min |
| Context window shown | `OLLAMA_CONTEXT_LENGTH` (32768) | the model's `context_length` |
| Needs a key | no | yes |

The UI picks provider and model per message. An unavailable provider is never swapped for another, so a
local choice never silently goes to the cloud.

### Custom OpenRouter models

In Settings you can add any OpenRouter model by id, with an optional display name. It needs an
OpenRouter key. The id is checked against OpenRouter's full list, and its capabilities are stored in
`custom_models`. Added models come first in the model picker and skip the open-weight filter.

A model without tool support still works: the backend searches the documents with your message first,
puts the results into the question, and calls the model once without tools.

### Reasoning (live thinking)

```
 stream chunk
   |-- delta.reasoning / delta.reasoning_content  (Ollama, OpenRouter) --> thinking
   +-- delta.content --> ThinkSplitter --+-- inside <think>...</think> --> thinking
                                         +-- outside ------------------> answer
```

`ChatOpenAI` drops the reasoning field, so `agents/llm.py` uses a small subclass that keeps it.
`agents/think.py` splits inline `<think>` tags, even when a tag is cut across two chunks. Some
OpenRouter models reason only when asked; for those Engram sends `reasoning: {enabled: true}`. Models
that do not reason simply produce no thinking.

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
`EMBEDDING_DIMENSIONS`. With `EMBEDDING_PROVIDER=ollama` (default) it calls Ollama's native `/api/embed`
with `num_ctx=EMBEDDING_NUM_CTX` and `keep_alive=OLLAMA_KEEP_ALIVE`, which keeps the embedder near 1 GB.
Sent in batches of `EMBEDDING_BATCH_SIZE` (64). It is not selectable per request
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
    +-----+------+--------------+                                            |
    v            v              v (401, no usable token)    model calls mcp_<server>_<tool>?
 connected     error        needs_auth                                       |
 cache tools   clear tools, clear tools, wait for Connect                    v
                                                           connect -> tools/call -> close
                                                           truncate, wrap as <tool_output>
                                                             |
                                          cannot connect? mark server "error"
                                          401, no refresh? mark it "needs_auth"
                                          call works?     mark it "connected" again
```

The tool list is cached so a chat turn costs no network traffic unless a tool is really used. Transports
are `streamable_http` (default) and `sse`. There is no stdio; Engram never starts a local process.

Servers can also use OAuth: **Connect** on a `needs_auth` server signs you in, and every later request
carries the access token, refreshed when needed. The whole flow is in
[pipeline.md](pipeline.md#part-c-signing-in-to-an-mcp-server-oauth).

A server in `error` offers no tools until you refresh it (or change its URL, transport or headers). The
same happens if its stored headers can no longer be decrypted. A tool that fails or is slow does not
mark the server; only a lost connection does. Changing the URL to another origin (scheme, host or port)
removes the stored headers, unless you send new ones, so a secret never goes to a new place.

Safety: headers are encrypted and only their names come back from the API, output is treated as untrusted,
calls time out after `MCP_TIMEOUT_SECONDS`, and error messages never include the URL. See
[Security](#16-security) for the open SSRF caveat.

---

## 12. Context utilization

Each answer records how the model's context window was filled. The chat's Context panel shows it.

```
 context_window = 32768
 +--------+------------------+--------+----------+---------+-----------+------+------------+--------------+------------+------+
 | system | tool_definitions | memory | recalled | history | artifacts | user | tool_calls | tool_results | completion | free |
 |        |                  |        |          |         |           | _msg |            |              |            |      |
 +--------+------------------+--------+----------+---------+-----------+------+------------+--------------+------------+------+
 |<------------------------------------------------------ used_tokens ------------------------------------------------>|
```

Measured on the **largest** model call of the turn, after trimming, so it shows what was really sent. `completion` is the
final answer. All segments are `tiktoken` estimates, marked `estimated: true`.

| Segment | Contains |
|---|---|
| `system` | system prompt, scope note, `/no_think`, final-answer nudge |
| `tool_definitions` | JSON schemas of the bound tools, MCP ones included |
| `memory` | the thread memory block |
| `recalled` | quoted older messages |
| `history` | earlier messages sent verbatim |
| `artifacts` | the "Artifacts in this chat" list |
| `user_message` | the current question |
| `tool_calls` | the model's tool requests (name and arguments) |
| `tool_results` | what the tools returned |
| `completion` | the answer |

The same object (`metadata.context`) also has `context_window`, `used_tokens`,
`history_messages_included`, `history_messages_total`, `memory_window`, `memory_version`,
`recalled_messages` and `retrieved_chunks`.

`metadata.prompt_tokens` and `completion_tokens` are different: they are the provider's own counts,
summed over every call in the turn.

The panel (`frontend/src/features/chat/context/`) shows the latest turn as a stacked bar and legend, how
much history fit, the memory version and recalled count (with **View memory**), and thread totals it
computes from message metadata (turns, tokens, chunks, tool calls,
average latency). Older messages without this data are fine.

---

## 13. Data model

The full ERD (every table and column, as Mermaid diagrams) is in [erd.md](erd.md). The sketch below is the short version.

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

 +-------------------------------+
 | conversation_memory           |   1 row per chat
 |-------------------------------|
 | conversation_id  PK, FK casc  |
 | summary                       |
 | facts (jsonb)                 |   [{text, source_message_id}]
 | decisions, open_items (jsonb) |
 | covers_until_message_id       |
 | version, model                |
 | edited_by_user, updated_at    |
 +-------------------------------+

 +-------------------------------+        +----------------------------------+
 | artifacts                     |  1  n  | artifact_versions                |
 |-------------------------------|--------|----------------------------------|
 | id                PK          |        | artifact_id   PK, FK casc        |
 | conversation_id   FK casc     |        | version       PK                 |
 | message_id        FK setnull  |        | content (text)                   |
 | title, type, language         |        | message_id    FK setnull         |
 | current_version, size_bytes   |        | created_at                       |
 | created_at, updated_at        |        +----------------------------------+
 +-------------------------------+

 +-------------------------+
 | app_settings            |
 |-------------------------|
 | key               PK    |   "background_models"
 | value (jsonb)           |
 +-------------------------+

 +-------------------------+
 | custom_models           |
 |-------------------------|
 | id                PK    |
 | provider, model_id      |  (unique together)
 | display_name            |
 | context_length, free    |
 | supports_tools          |
 | supports_reasoning      |
 +-------------------------+

 +-------------------------+        +-----------------------------------------+
 | provider_credentials    |        | mcp_servers                             |
 |-------------------------|        |-----------------------------------------|
 | provider          PK    |        | id PK, name UNIQUE, url, transport      |
 | api_key_encrypted       |        | headers_encrypted, enabled              |
 +-------------------------+        | disabled_tools (jsonb), tools (jsonb)   |
                                    | status, last_error, last_checked_at     |
                                    +--------------------+--------------------+
                                                         | 1  n
                                    +--------------------+--------------------+
                                    | mcp_oauth_entries                       |
                                    |-----------------------------------------|
                                    | key PK, server_id FK casc, kind         |
                                    | value_encrypted, expires_at             |
                                    +-----------------------------------------+
```

Deleting a document, conversation or MCP server cascades to its rows. A deleted conversation's vectors are
also removed from Qdrant. `custom_models`, `provider_credentials` and `app_settings` stand alone.
An assistant message keeps its sources, trace and stopped flag in `messages.meta`.

- Primary keys are UUIDs, except `provider_credentials.provider` and `app_settings.key`.
- All tables except `document_chunks`, `mcp_oauth_entries`, `conversation_memory` and `app_settings` have
  `created_at`. `conversation_memory` has `updated_at`. `documents`, `ingestion_jobs`, `conversations`,
  `provider_credentials`, `mcp_servers` and `custom_models` also have `updated_at`.
- Enums are stored as strings (`db/models/enums.py`): `SourceType` (`pdf`, `markdown`, `text`, `code`,
  `github`), `DocumentStatus`, `JobStatus`, `JobStage`, `McpTransport`, `McpStatus`, `ArtifactType` (also a check constraint).
- Migrations: `0001_initial`, `0002_provider_credentials`, `0003_mcp_servers`,
  `0004_custom_models`, `0005_custom_model_status`, `0006_mcp_oauth`, `0007_conversation_memory`,
  `0008_artifacts` (`artifacts` and `artifact_versions`, indexed on chat, type, `updated_at` and `lower(title)`).

---

## 14. API reference

All routes are under `/api/v1` (`API_PREFIX`). Interactive docs: http://localhost:8000/docs.

| Method | Path | Input | Returns |
|---|---|---|---|
| GET | `/health` | | `{status, database, qdrant, ollama}` (always 200) |
| GET | `/models` | | `{default_provider, providers[]}` |
| POST | `/documents` | multipart `file` | 202 `UploadResponse`, 200 if duplicate |
| POST | `/documents/github` | `{url, branch?}` | 202 `UploadResponse`, 200 if duplicate, 422 bad branch |
| GET | `/documents` | `?source_type&status` | `DocumentOut[]` |
| GET | `/documents/{document_id}` | | `DocumentOut` |
| DELETE | `/documents/{document_id}` | | 204 |
| POST | `/documents/{document_id}/reindex` | | 202 `JobOut` |
| GET | `/ingestion` | `?status` | `JobOut[]` (newest 100) |
| GET | `/ingestion/{job_id}` | | `JobOut` |
| POST | `/ingestion/{job_id}/retry` | | 202 `JobOut` |
| POST | `/search` | `SearchRequest` | `{results, count, latency_ms}` |
| POST | `/chat` | `ChatRequest` | `ChatResponse` |
| POST | `/chat/stream` | `ChatRequest` | `text/event-stream` ([events](streaming.md)) |
| GET | `/conversations` | | `ConversationOut[]` |
| POST | `/conversations` | `{title?}` | 201 `ConversationOut` |
| GET | `/conversations/{conversation_id}` | | `ConversationDetail` (messages, tool runs) |
| DELETE | `/conversations/{conversation_id}` | | 204 |
| GET | `/conversations/{conversation_id}/memory` | | `MemoryOut`, 404 if none yet |
| PUT | `/conversations/{conversation_id}/memory` | `{summary, facts, decisions, open, version?}` | `MemoryOut`, 409 if `version` is stale |
| GET | `/artifacts` | `?q&type&conversation_id&sort=updated\|created\|title&limit=50&offset` | `{items[], total}`, no content |
| GET | `/artifacts/{artifact_id}` | `?version` | the artifact with `content` and `versions[]` |
| PATCH | `/artifacts/{artifact_id}` | `{title}` | the artifact |
| DELETE | `/artifacts/{artifact_id}` | | 204, all versions |
| GET | `/settings/background-models` | | `{title: {provider, model}, memory: {provider, model}}` |
| PUT | `/settings/background-models` | same shape | same, 422 if OpenRouter has no key |
| GET | `/settings/providers` | | `ProviderCredentialOut[]` |
| PUT | `/settings/providers/{provider}` | `{api_key}` | `ProviderCredentialOut` (only `openrouter`) |
| DELETE | `/settings/providers/{provider}` | | 204 |
| GET | `/settings/models` | | `CustomModelOut[]` |
| POST | `/settings/models` | `{provider: "openrouter", model_id, display_name?}` | 201 `CustomModelOut`, 409 if added, 422 |
| PATCH | `/settings/models/{id}` | `{display_name}` | `CustomModelOut` |
| DELETE | `/settings/models/{id}` | | 204 |
| GET | `/settings/models/catalog` | `?q&limit` | OpenRouter catalog search ([details](model-providers.md#finding-models-search-instead-of-typing-ids)) |
| GET | `/settings/models/ollama/inspect` | `?name` | `OllamaModelInfo` |
| POST | `/settings/models/{id}/pull` | | retries a failed download |
| GET | `/mcp/servers` | | `McpServerOut[]` |
| POST | `/mcp/servers` | `McpServerCreate` | 201 `McpServerOut` |
| PATCH | `/mcp/servers/{server_id}` | `McpServerUpdate` | `McpServerOut` |
| DELETE | `/mcp/servers/{server_id}` | | 204 |
| POST | `/mcp/servers/{server_id}/refresh` | | `McpServerOut` |
| POST | `/mcp/servers/{server_id}/oauth/start` | | `{authorization_url}` |
| POST | `/mcp/servers/{server_id}/oauth/disconnect` | | `McpServerOut` |
| GET | `/mcp/oauth/callback/{issuer_hash}` | `?code&state` | HTML page, opened by the browser |

Main request bodies (exact shapes in `backend/app/schemas/`):

```
SearchRequest  { query (1..2000), top_k? (1..50), score_threshold? (0..1),
                 document_id?, repository_id?, source_type?, chunk_type? }
ChatRequest    { message (1..4000), conversation_id?, repository_id?, document_id?,
                 provider? ("ollama" | "openrouter"), model?,
                 retry_message_id? (then conversation_id is required, message is not) }
```

---

## 15. Frontend

React 19, TypeScript, Vite, Tailwind 4, shadcn/ui, React Query, React Router, `motion`.

### Layers (`frontend/src/`)

```
 pages/            ChatPage  ArtifactsPage  ArtifactPage  DocumentsPage  IngestionPage  SearchPage  SettingsPage  NotFoundPage
    |
 features/         chat (+ context, memory)   artifacts (+ library, render)   documents   ingestion   search   settings   mcp
    |
 hooks/            one React Query hook per query or mutation; keys in queryKeys.ts
    |
 api/              typed functions per resource; client.ts does fetch and errors (ApiError)
    |              chatStream.ts + sse.ts read the chat event stream
    |
 FastAPI           VITE_API_BASE_URL

 shared:  components/ (app widgets)   components/ui/ (shadcn)   components/layout/   types/api.ts
```

Server data lives in the React Query cache. The one other store is the live chat turn (below). Lists poll while work is in
progress: documents and jobs every 2 s (jobs drop to 15 s when idle), health every 15 s.

### Layout

```
 +------------+--------------------------------------------------+-----------------+
 | left nav   |  page (main)                                     | MCP servers     |
 |            |  Chat page:            [model · source][Context] | panel           |
 |  Chat      |  +-------------+------------------+------------+ |                 |
 |  Artifacts |  | conversation| messages         | Context,   | | add, edit,      |
 |  Documents |  | list        |                  | code or    | | connect, delete |
 |  Ingestion |  |             |                  | artifact   | | toggle tools    |
 |  Search    |  |             | composer         | panel      | |                 |
 |  Settings  |  +-------------+------------------+------------+ |                 |
 | footer:    |                                                  |                 |
 | MCP, theme,|                                                  |                 |
 | health     |                                                  |                 |
 +------------+--------------------------------------------------+-----------------+
```

The two right panels depend on the window width (`hooks/usePanel.ts`):

```
 width          panels
 < 1400 px      slide-over sheets
 1400-1699 px   docked, one at a time (opening one closes the other)
 >= 1700 px     both can be docked
```

Docked panels remember whether they were open (`localStorage`). The code panel is the exception: opening
it closes the other two, and it is never remembered. Artifacts open in the same panel. Its width can be dragged from 360px to
min(60vw, 900px), always leaving 400px for the chat, and that width is saved.

- `components/layout/AppShell.tsx` holds the left sidebar, the page and a right slot. `App.tsx` puts
  `features/mcp/McpSidebar` in that slot, so MCP management is available on every page.
- Open it with the MCP button in the left sidebar footer (`McpTrigger`, shows the number of connected
  servers) or Ctrl/Cmd+Shift+M. See [mcp.md](mcp.md).
- On small screens the left sidebar opens from a top bar.

### Streaming a chat turn

```
 ChatView --> useChat --> turnStore.startTurn --> chatStream (fetch) --> sse parser
                              |                                             |
                              |<------------- turnReducer.applyEvent <------+
                              v
               MessageBubble: TraceTimeline (ThinkingBlock, ToolStep) + answer text
                              |
                              v  on done / stop
               write the two messages into the React Query cache, drop the live turn
```

`features/chat/stream/turnStore.ts` holds one live turn per thread, outside React, so switching threads
does not lose it. Text deltas repaint at most once per frame. `turnReducer.ts` is a pure function from
event to state. `features/chat/trace/` draws the timeline, live or from saved `meta.trace`. Old
messages without a trace are built from `tool_executions`.

### Behaviour worth knowing

- **Settings** has a `BackgroundModelsCard` (which model writes titles and thread memory, local or
  OpenRouter) and two model sections: `LocalSection` (add an Ollama model by name: inspect card with size,
  parameters, quantization and device fit, then Add or Download & add with live progress) and
  `OpenRouterSection` (one API key row with Replace/Remove, then models added from a searchable catalog
  or an exact id with "Did you mean" suggestions).
- **Model and source** are one popover in the chat header (`chat/ChatSettingsPopover.tsx`): provider,
  a searchable model list ("Your models" first, then Free / Paid for OpenRouter or Installed for local
  models), and the source (all knowledge or one repository).
- **Responses**: thinking and tool steps fold away when the answer is done, sources start folded, and
  saved answers have Retry and Copy.
- **Thread memory**: the Context panel shows the memory version and recalled count. **View memory** opens
  a sheet (`chat/memory/`) with summary, facts, decisions and open items; facts have a chip that scrolls to
  the source message, and everything can be edited. A save over a newer version is a 409; **Reload** keeps
  the draft.
- **Artifacts**: each one an answer wrote is a card (`artifacts/ArtifactCard.tsx`). The panel
  (`ArtifactDetail.tsx`) has Preview / Code, a version picker, Copy, Download and Open in new tab (HTML and
  SVG). `render/` draws HTML and SVG in a sandboxed iframe, mermaid through a lazily loaded `mermaid`,
  markdown like an answer, and code with highlighting. The library (`artifacts/library/`) has a grid or list
  (stored as `engram.artifacts.view`) with live thumbnails for small HTML, SVG and diagrams.
- **Long code blocks** (over 20 lines or 1200 characters) become cards that open the code panel
  (`chat/markdown/`).
- **MCP sign-in**: `useMcpSignIn` opens the provider's page in a new tab and polls until the status changes.
- **Stop** is a button in the composer, or Esc. Reloading or closing the tab also stops the turn.
- **New chats** get their URL as soon as `start` arrives. Drafts are kept per thread (`chat/drafts.ts`).
- **Composer**: a counter appears from 3600 characters. Send is disabled above 4000; text is never cut.
- **Errors**: an `ErrorBoundary` in `AppShell` catches page crashes. If a page chunk is missing (after a
  new deploy) it reloads once.
- **Deleting a chat** drops it from the cache and goes to `/`.
- **MCP edit** warns when a new URL host will clear stored headers, and fills in the old header names.
- **Jobs** at the retry limit show a disabled Retry button.
- **Documents** with a partly indexed repository show a Truncated badge.

### Theming, routing, motion

- Colors are CSS variables in `src/index.css`: teal primary, with a dark navy base in dark mode. The font
  is Nunito Sans (Geist Mono for code). Dark is the default;
  the choice is stored as `engram.theme` and applied in `index.html` before React loads.
- Routes (`App.tsx`): `/`, `/chat/:conversationId`, `/artifacts`, `/artifacts/:id`, `/documents`, `/ingestion`, `/search`, `/settings`,
  and a 404.
- Each page is lazy-loaded (its own JS chunk), with `PageSkeleton` shown while it loads.
- Motion is configured once in `main.tsx` and respects the reduced-motion setting.
- The chosen provider and model are stored as `engram.model-selection`.
- In answers, `[n]` becomes a button that opens the matching source card. A remark plugin does this on
  plain text only, so code is never touched (`chat/citations.ts`).

---

## 16. Security

| Area | What protects it |
|---|---|
| Untrusted content | retrieved text and MCP output are wrapped in tags, tags inside them are escaped, and the system prompt says never to follow instructions found there |
| Tools | search and analysis tools are read-only; artifact tools write only this chat's artifacts; arguments validated; loop capped |
| Artifacts | content written by the model is rendered in a sandbox (below) |
| Secrets at rest | OpenRouter key, MCP headers and OAuth tokens are Fernet-encrypted, key = SHA-256 of `SECRET_KEY` |
| Secrets on the way out | API returns a masked key and header names only |
| Uploads | filename sanitized, extension allowlist, `MAX_UPLOAD_MB`, text and chunk caps |
| GitHub | strict URL and branch patterns, size limits, archive read in memory, nothing executed |
| Answers | Markdown images are not loaded in the UI, so an answer cannot leak data through an image URL |
| Network | dev and prod ports are bound to `127.0.0.1` |
| Logs | `httpx` and `mcp` loggers only log warnings, because URLs can carry tokens |

Every request also passes these checks (`main.py`, `api/middleware.py`):

```
 request
   |
   v
 Host in ALLOWED_HOSTS?  ------------------- no --> 400
   |
 POST / PUT / PATCH / DELETE with an Origin that is
 not in CORS_ORIGINS and not our own host? - yes -> 403     (no Origin header: allowed)
   |
 body over 1 MB, or MAX_UPLOAD_MB + 1 MB
 for multipart? (counted while streaming) -- yes -> 413
   |
   v
 route
```

This stops another website in your browser from writing to your local Engram. It is not a login.
NUL characters are stripped from text before it reaches the database. With `APP_ENV=prod`, a weak
`SECRET_KEY` (short or a placeholder) stops startup; elsewhere it logs a warning.

### Artifact content

An artifact is text a model wrote, possibly steered by a document it read, so it is treated as untrusted.

```
 html      iframe sandbox="allow-scripts" + CSP     scripts run, but in an opaque origin: no app
                                                    cookies, storage, DOM or API
 svg       iframe sandbox="" + CSP                  no scripts
 mermaid   drawn with securityLevel "strict",       no scripts
           then shown in an iframe sandbox=""
 markdown  the same renderer as answers             images are not loaded
 code      highlighted text

 CSP: default-src 'none';
      script-src 'unsafe-inline' cdn.jsdelivr.net unpkg.com cdnjs.cloudflare.com;
      style-src 'unsafe-inline' https:;  img-src data: https:;  font-src https: data:
```

The frame never gets `allow-same-origin`. **Open in new tab** wraps the content in the same sandboxed
frame, and **Download** saves it as plain text.

Known limits: an HTML artifact can still navigate its own frame to an external URL. The new page stays in
the sandbox and gets no app data. It can also load images, styles and fonts over `https`, and scripts from
the three CDNs, so whatever the model wrote into those URLs leaves your machine when it is previewed
(library thumbnails included).

Read these before exposing Engram to anyone:

- **No authentication.** It is a single-user app. `X-User-Id` is only a label that filters the
  conversation list; it is not a security boundary. Anyone who can reach the API can do anything.
- **SSRF.** MCP URLs are not restricted. The backend will call whatever `http(s)` address you enter,
  including internal ones.
- The MCP OAuth callback is not tied to a browser session; every sign-in belongs to the one local user.
- MCP URLs are stored and returned in plain text. Put secrets in headers, not in the URL.
- Prompt-injection defences reduce risk; they do not remove it. Only connect MCP servers you trust.

If you rotate `SECRET_KEY`, stored keys and headers can no longer be read. Enter them again.

---

## 17. Observability

- JSON logs on stdout (`core/logging.py`), one `event` per line. Follow them with `make logs`.
- Every HTTP request logs `http_request` and returns `X-Request-ID` and `X-Response-Time-ms`.
  For a stream, that time is until the response starts, not until the answer ends.
  The request id appears in that line, not in other log events.
- Useful events: `ingestion_stage`, `ingestion_completed`, `ingestion_failed`, `stale_jobs_requeued`,
  `retrieval`, `tool_execution`, `chat_completed`, `chat_stream_failed`, `mcp_connect_failed`.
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
| | `ALLOWED_HOSTS` | `["localhost","127.0.0.1","backend","host.docker.internal"]` |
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
| | `TITLE_MODEL`, `OLLAMA_KEEP_ALIVE` | `qwen3:0.6b`, `2m` |
| | `LLM_TEMPERATURE`, `LLM_TIMEOUT_SECONDS`, `LLM_MAX_RETRIES` | `0.1`, `180`, `2` |
| Embeddings | `EMBEDDING_PROVIDER`, `EMBEDDING_NUM_CTX` | `ollama`, `2048` |
| | `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY` | `http://host.docker.internal:11434/v1`, `ollama` |
| | `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` | `qwen3-embedding:0.6b`, `1024` |
| | `EMBEDDING_BATCH_SIZE` | `64` |
| Chunking | `CHUNK_SIZE_TOKENS`, `CHUNK_OVERLAP_TOKENS` | `800`, `120` |
| Retrieval | `RETRIEVAL_TOP_K`, `RETRIEVAL_SCORE_THRESHOLD` | `5`, `0.3` |
| | `CONTEXT_TOKEN_BUDGET` | `6000` |
| Token budget | `CONTEXT_DEFAULT_TOKENS`, `COMPLETION_RESERVE_TOKENS` | `32768`, `2048` |
| Agent | `AGENT_MAX_ITERATIONS` | `5` |
| Artifacts | `ARTIFACT_MAX_BYTES` | `500000` |
| History | `HISTORY_TAIL_RATIO`, `MEMORY_WINDOW_MESSAGES` | `0.3`, `40` |
| Thread memory | `MEMORY_PROVIDER`, `MEMORY_MODEL` | `ollama`, `qwen3:1.7b` |
| | `MEMORY_NUM_CTX`, `MEMORY_REBUILD_EVERY` | `8192`, `5` |
| Recall | `CONVERSATION_INDEX_COLLECTION` | `conversation_messages` |
| | `RECALL_TOP_K`, `RECALL_SCORE_THRESHOLD`, `RECALL_MIN_CHARS` | `4`, `0.4`, `20` |
| MCP | `MCP_TIMEOUT_SECONDS`, `MCP_MAX_RESULT_CHARS` | `30`, `8000` |
| | `PUBLIC_API_URL` | `http://localhost:8000` |
| Uploads | `UPLOAD_DIR`, `MAX_UPLOAD_MB` | `/data/uploads`, `20` |
| | `ALLOWED_EXTENSIONS` | documents and common source files, see `config.py` |
| | `MAX_EXTRACTED_CHARS`, `MAX_CHUNKS_PER_DOCUMENT` | `5000000`, `5000` |
| Worker | `WORKER_POLL_INTERVAL_SECONDS` | `2.0` |
| | `JOB_MAX_RETRIES`, `JOB_STALE_AFTER_SECONDS` | `3`, `600` |
| GitHub | `GITHUB_TOKEN` | empty (optional; sent only with the tarball download) |
| | `GITHUB_MAX_FILES`, `GITHUB_MAX_FILE_KB` | `500`, `200` |

`OLLAMA_CONTEXT_LENGTH` is the window Engram budgets and reports for local models. `make ollama` also
starts Ollama with it. If Ollama was already running, keep the two in step yourself.

Frontend: `frontend/.env` (shared, `VITE_APP_NAME`), `.env.development` and `.env.production`
(`VITE_API_BASE_URL`). Personal overrides go in `.env.[mode].local`, which is gitignored. These values end
up in the browser, so never put secrets there.

---

## 19. Testing and evaluation

| What | Where | Run |
|---|---|---|
| Backend unit tests (offline) | `backend/tests/unit/` | `make test` |
| Thread memory evaluation | `backend/tests/evaluation/` | `make eval-memory` |
| Frontend typecheck, lint, unit tests | `frontend/` (`*.test.ts`) | `make test` |
| Retrieval evaluation | `backend/tests/evaluation/` | `make seed`, then `make eval` |

The evaluation runs labelled questions (`dataset.json`) against the sample docs and prints Precision@K,
Recall@K and MRR. It fails below a floor (defaults: precision 0.2, recall 0.8, MRR 0.7). It needs the
running stack and a real embedding model.

### Running without Docker

Only Postgres and Qdrant stay in Docker. The API, worker and frontend run on your machine.

```bash
make setup                      # creates backend/.env
# in backend/.env: comment out the "dev" section, uncomment the "local" section
make -C backend install         # venv and dependencies (PYTHON=... to pick another Python)
make -C backend infra           # start postgres and qdrant
make -C backend migrate
make -C backend run             # API on :8000
make -C backend worker          # second terminal
make -C frontend install
make -C frontend dev            # third terminal, :5173
```

The `local` section points at `localhost` (Postgres on 5433). Switch back to the `dev` section before
`make dev`. Ollama must be running too.

---

## 20. Known limits and next steps

Limits today:

- Single user, no authentication, no SSRF allowlist for MCP URLs.
- A local model can take a while to answer. Streaming shows progress; it does not make it faster.
- `[n]` markers show as plain text while streaming. They become buttons, with sources, at `done`.
- Stopping before the run begins saves nothing from the turn.
- A stopped turn counts tokens only for LLM calls that had finished, often zero.
- OpenRouter models that reason only when asked are asked to. Reasoning tokens may be billed.
- A stopped tool is saved in `tool_executions` with `duration_ms` 0; the trace has the real time.
- Token counts are `tiktoken` estimates, not the model's own tokenizer. The budget is built on them.
- PDF page numbers are not stored; citations use line numbers in the extracted text.
- An MCP server marked `error` stays off until you refresh it.
- Changing `EMBEDDING_MODEL` means reindexing every document.
- Re-uploading the same failed file twice at the same moment can queue two jobs.
- A failed *reindex* keeps the old points plus any new batches it wrote, until the next successful run
  prunes them.
- Stale detection uses the last stage change. With several workers, a single stage longer than
  `JOB_STALE_AFTER_SECONDS` could be picked up twice.
- `GET /documents` runs one job query per document.
- Artifact search reads content without an index, and every version is a full copy.
- Only `github.com` repositories; no other Git hosts.

Possible next steps: hybrid keyword search, a reranker, auth and multi-tenancy, an MCP URL
allowlist, OpenTelemetry export.
