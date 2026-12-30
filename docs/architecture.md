# Engram — Architecture

Engram is an AI engineering knowledge assistant: asynchronous document and repository ingestion, semantic retrieval over Qdrant, RAG answers with verifiable citations, and an LLM tool-calling agent with conversational memory. Source requirements live in [prd.md](prd.md).

## 1. System overview

```
                ┌──────────────┐
                │   Frontend   │  React + TypeScript (Vite)
                └──────┬───────┘
                       │ REST /api/v1
                ┌──────▼───────┐        ┌──────────────┐
                │  API (FastAPI)│──────▶│  PostgreSQL  │  metadata, jobs, conversations, tool traces
                └──────┬───────┘        └──────▲───────┘
                       │                       │ poll + SKIP LOCKED
                       │                ┌──────┴───────┐
                       │                │    Worker    │  parse → chunk → embed → upsert
                       │                └──────┬───────┘
                ┌──────▼───────────────────────▼──┐
                │             Qdrant               │  vectors + chunk payloads
                └──────────────────────────────────┘
```

Two deployable services (`backend`, `frontend`). The backend image runs as two processes: `api` and `worker`. Infra: PostgreSQL 16, Qdrant.

### Design principles
1. Ingestion, retrieval and orchestration are separate packages with no cross-imports except through service interfaces.
2. Business logic does not depend on LangChain objects; LangChain is confined to `agents/` and provider adapters.
3. Embedding provider and vector store sit behind small protocols (`Embedder`, `VectorStore`).
4. Retrieved content is untrusted: wrapped in delimited blocks, never treated as instructions, never executed.
5. Ingestion is idempotent: Qdrant point IDs are deterministic (`uuid5(document_id:sequence:content_hash)`), and a document's points are deleted before re-insert.
6. LLM calls are external dependencies: timeouts, bounded retries, iteration caps.
7. Sources are built from retrieval results only, never from LLM text.

## 2. Repository layout

```
engram/
├── Makefile                 # make dev / down / logs / test / eval
├── docker-compose.yml
├── docs/
├── backend/
│   ├── Makefile
│   ├── Dockerfile
│   ├── .env.example         # single env file, local/dev/prod sections
│   ├── requirements.txt / requirements-dev.txt
│   ├── alembic.ini
│   ├── scripts/             # entrypoint.sh, seed.py
│   ├── app/
│   │   ├── main.py
│   │   ├── api/routes/      # documents, ingestion, search, chat, conversations, health
│   │   ├── api/dependencies.py
│   │   ├── core/            # config, logging, exceptions, observability, tokens
│   │   ├── db/              # session, models/, repositories/, migrations/
│   │   ├── schemas/         # pydantic request/response models
│   │   ├── ingestion/       # parsers/, chunkers/, embedding, sources, pipeline, service
│   │   ├── retrieval/       # vector_store, retriever, context, service
│   │   ├── agents/          # orchestrator, agent_loop, prompts, memory, llm, usage, chains/, tools/
│   │   └── workers/         # ingestion_worker
│   └── tests/               # unit/, evaluation/, fixtures/
└── frontend/
    ├── Makefile
    ├── Dockerfile           # dev target (vite) + prod target (nginx)
    ├── .env.local / .env.development / .env.production
    └── src/                 # api/, components/, features/, pages/, hooks/, types/
```

## 3. Data model (PostgreSQL)

String columns for enums (no PG enum types). All PKs UUID. Timestamps `timestamptz`, server default `now()`.

| Table | Columns |
|---|---|
| `documents` | id, name, source_type, source_ref, file_path (nullable), content_hash (unique), status, chunk_count (int, default 0), meta (jsonb), error_message (nullable), created_at, updated_at, ingested_at (nullable) |
| `ingestion_jobs` | id, document_id (FK cascade), status, stage (nullable), retry_count, max_retries, error_message, created_at, updated_at, started_at, finished_at |
| `document_chunks` | id (= Qdrant point id), document_id (FK cascade), sequence, content_hash, file_path, start_line, end_line, chunk_type |
| `conversations` | id, user_id (nullable string), title, created_at, updated_at |
| `messages` | id, conversation_id (FK cascade), role (`user`/`assistant`), content, meta (jsonb), created_at |
| `tool_executions` | id, conversation_id (FK cascade), message_id (FK set null, nullable), tool_name, input (jsonb), output_summary, status, error, duration_ms, created_at |

Enums (`app/db/models/enums.py`, `str, Enum`):
- `SourceType`: `pdf`, `markdown`, `text`, `code`, `github`
- `DocumentStatus`: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`
- `JobStatus`: `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`
- `JobStage`: `validating`, `extracting`, `chunking`, `embedding`, `indexing`, `finalizing`

A GitHub repository is one `documents` row (`source_type=github`, `source_ref=<repo url>`); its `id` is the `repository_id` used in filters. Every chunk carries `file_path` within the repo.

Users: single-user MVP. `conversations.user_id` is an optional free-form string (client may send `X-User-Id`). No users table.

## 4. Vector schema (Qdrant)

Collection `engineering_knowledge`, cosine distance, size = `EMBEDDING_DIMENSIONS`. Payload indexes on `document_id`, `repository_id`, `source_type`, `chunk_type`.

```json
{
  "chunk_id": "uuid", "document_id": "uuid", "repository_id": "uuid|null",
  "document_name": "auth.md", "source_type": "markdown", "file_path": "docs/auth.md",
  "chunk_type": "section|function|class|code|text", "content": "...",
  "start_line": 20, "end_line": 55, "sequence": 3,
  "content_hash": "sha256", "embedding_model": "qwen3-embedding:0.6b"
}
```

## 5. Ingestion pipeline

```
POST /documents ─▶ validate (ext, size) ─▶ sha256 ─▶ duplicate? return existing
                                          └▶ save file ─▶ documents(PENDING) + ingestion_jobs(QUEUED) ─▶ 202
worker loop:  requeue stale RUNNING ─▶ claim QUEUED (FOR UPDATE SKIP LOCKED) ─▶
  extracting ─▶ chunking ─▶ embedding (batched) ─▶ indexing (delete doc points, upsert) ─▶ finalizing
  success: job COMPLETED, document COMPLETED, chunk rows replaced
  failure: retry_count++, job FAILED with error; document FAILED. Retry via API re-queues.
```

- Parsers: PDF (`pypdf`, page-aware), Markdown, TXT, code (by extension).
- Chunkers: markdown header-aware → token splitter; code → `RecursiveCharacterTextSplitter.from_language` (structure-aware); text → token splitter. Token length via `tiktoken`. Defaults 800 / 120 overlap. Every chunk records start/end line.
- GitHub: public repo tarball via `codeload.github.com`, filtered by extension, size and `GITHUB_MAX_FILES`. Read-only; nothing is executed.
- Stale-job recovery: RUNNING jobs not updated for `JOB_STALE_AFTER_SECONDS` are re-queued on worker loop.

## 6. Retrieval

`RetrievalService.search(query, top_k, score_threshold, filters)`:
embed query → Qdrant search with payload filter → score threshold → dedupe (same document + overlapping lines) → `SearchResult[]` with scores.
`ContextBuilder` packs results into a token budget (`CONTEXT_TOKEN_BUDGET`), each chunk wrapped as `<source id="n" ...>…</source>`.

Retrieval is LLM-free and independently testable; `tests/evaluation` measures Precision@K, Recall@K, MRR against a labelled dataset.

## 7. Agent orchestration

Single tool-calling agent (LangChain `ChatOpenAI.bind_tools` against an OpenAI-compatible provider — local Ollama or OpenRouter, chosen per request, see [model-providers.md](model-providers.md)) with a backend-controlled loop:

1. Load conversation (or create), last `MEMORY_WINDOW_MESSAGES` messages as history.
2. System prompt: grounding rules, untrusted-content rule, tool catalogue, cite with `[n]`.
3. Loop up to `AGENT_MAX_ITERATIONS`: LLM → tool calls → validated by pydantic arg schemas → executed by registry → results fed back as `ToolMessage`.
4. Every tool call timed and persisted to `tool_executions`.
5. Sources: union of chunks returned by search tools, ordered by score; only these are cited.
6. Persist user + assistant messages; assistant `meta` = `{sources, tool_executions, metadata}`.

Tools (`app/agents/tools/`):

| Tool | Input | Output |
|---|---|---|
| `search_documentation` | query, document_id?, source_type? | chunks + metadata + scores |
| `search_repository` | repository_id, query | files, snippets, paths, lines |
| `summarize_document` | document_id | summary, key concepts, decisions (summary chain) |
| `analyze_code` | code, question | explanation, dependencies, observations (analysis chain) |

Tools never execute code, never access the filesystem beyond indexed data, never see env vars.

## 8. API (`/api/v1`)

| Method | Path | Body / Query | Response |
|---|---|---|---|
| GET | `/health` | | `{status, database, qdrant}` |
| POST | `/documents` | multipart `file` | 202 `UploadResponse` (200 if duplicate) |
| POST | `/documents/github` | `{url, branch?}` | 202 `UploadResponse` |
| GET | `/documents` | `?source_type&status` | `DocumentOut[]` |
| GET | `/documents/{id}` | | `DocumentOut` |
| DELETE | `/documents/{id}` | | 204 |
| POST | `/documents/{id}/reindex` | | 202 `JobOut` |
| GET | `/ingestion` | `?status` | `JobOut[]` |
| GET | `/ingestion/{job_id}` | | `JobOut` |
| POST | `/ingestion/{job_id}/retry` | | 202 `JobOut` |
| POST | `/search` | `SearchRequest` | `SearchResponse` |
| POST | `/chat` | `ChatRequest` | `ChatResponse` |
| GET | `/conversations` | | `ConversationOut[]` |
| POST | `/conversations` | `{title?}` | 201 `ConversationOut` |
| GET | `/conversations/{id}` | | `ConversationDetail` |
| DELETE | `/conversations/{id}` | | 204 |

Errors: `{"detail": "message"}` with 400/404/409/413/422/502.

### Schemas

```
JobOut          { id, document_id, status, stage, retry_count, max_retries, error_message, created_at, started_at, finished_at }
DocumentOut     { id, name, source_type, source_ref, content_hash, status, chunk_count, error_message, meta, created_at, updated_at, ingested_at, latest_job: JobOut|null }
UploadResponse  { document: DocumentOut, job: JobOut|null, duplicate: bool }
GithubRequest   { url: str, branch: str|null }

SearchRequest   { query (1..2000), top_k?: 1..50, score_threshold?: 0..1, document_id?, repository_id?, source_type?, chunk_type? }
SearchResult    { chunk_id, document_id, document_name, source_type, file_path, start_line, end_line, chunk_type, content, score }
SearchResponse  { results: SearchResult[], count, latency_ms }

ChatRequest     { conversation_id?: uuid, message (1..4000), repository_id?: uuid, document_id?: uuid }
Source          { index, document_id, document, location, start_line, end_line, relevance_score, snippet }
ToolExecutionInfo { tool, status, duration_ms, input, error }
ChatMetadata    { model, retrieval_count, tool_calls: str[], latency_ms, llm_latency_ms, retrieval_latency_ms, prompt_tokens, completion_tokens, iterations }
ChatResponse    { conversation_id, message_id, answer, sources: Source[], tool_executions: ToolExecutionInfo[], metadata: ChatMetadata }

ConversationOut    { id, title, created_at, updated_at }
MessageOut         { id, role, content, meta, created_at }
ToolExecutionOut   { id, message_id, tool_name, input, output_summary, status, error, duration_ms, created_at }
ConversationDetail { ...ConversationOut, messages: MessageOut[], tool_executions: ToolExecutionOut[] }
```

## 9. Observability

Structured JSON logs (`app/core/logging.py`) with stage-level events for ingestion. `app/core/observability.py` provides a `timer()` context manager; latencies (request, embedding, retrieval, LLM, per tool) and token usage are logged and returned in `ChatMetadata` / persisted in `tool_executions`. Each HTTP response carries `X-Request-ID` and `X-Response-Time-ms`.

## 10. Configuration

Backend: one `backend/.env` (copied from `.env.example`) with `local`, `dev` (docker, default active) and `prod` sections; inactive sections stay commented. Frontend: `.env.local`, `.env.development`, `.env.production` (only `VITE_*` vars, no secrets).

## 11. Running

```
make models  # pull qwen3:30b-a3b + qwen3-embedding:0.6b into host Ollama
make setup   # copy backend/.env.example → backend/.env
make dev     # postgres, qdrant, api, worker, frontend
make seed    # index sample docs in backend/tests/fixtures/docs
make eval    # retrieval evaluation (Precision@K, Recall@K, MRR)
make test    # backend unit tests + frontend typecheck
```

Frontend http://localhost:5173 · API http://localhost:8000/docs · Qdrant http://localhost:6333/dashboard · Postgres localhost:5433 (override with `POSTGRES_HOST_PORT`)

## 12. Deferred (documented, not built)

Hybrid keyword search (FR-14), reranker, OpenTelemetry exporter, streaming responses, auth/multi-tenant, Celery/Redis (the Postgres `SKIP LOCKED` queue supports multiple workers already).

## 13. Context utilization

Each assistant turn records how the model's context window was used, so the chat UI can show a per-thread usage panel.

Measured on the **largest LLM call of the turn** (normally the final one, which carries the system prompt, history, user message and every tool call/result so far). Token counts are tiktoken estimates (`cl100k_base`) and labelled as estimates; `ChatMetadata.prompt_tokens` / `completion_tokens` remain the provider-reported totals summed over all iterations.

```
ContextUsage {
  context_window: int | null,          # model limit; Ollama = OLLAMA_CONTEXT_LENGTH (default 32768), OpenRouter = catalog context_length
  used_tokens: int,                    # sum of breakdown
  breakdown: {
    system: int,                       # system prompt + scope note
    tool_definitions: int,             # JSON schemas of tools bound to the call
    history: int,                      # prior conversation messages included via memory window
    user_message: int,
    tool_calls: int,                   # assistant tool-call requests (name + args)
    tool_results: int,                 # tool outputs fed back (retrieved chunks, summaries, analyses)
    completion: int                    # final answer tokens (estimate)
  },
  history_messages_included: int,
  history_messages_total: int,         # messages in the thread before this turn
  memory_window: int,                  # MEMORY_WINDOW_MESSAGES
  retrieved_chunks: int,               # chunks returned by search tools this turn
  estimated: true
}
ChatMetadata + context: ContextUsage | null
```

`/models` fills `context_length` for Ollama models from `OLLAMA_CONTEXT_LENGTH`. Persisted in assistant `meta.metadata.context`; older messages without it are tolerated.

The frontend **Context panel** (collapsible right sidebar in chat, state persisted) shows for the current thread: a stacked bar of the latest turn's breakdown against `context_window`, a legend with tokens and %, memory-window coverage (e.g. "10 of 14 messages in context"), and thread totals computed client-side from message metadata (turns, provider tokens in/out, tool calls per tool, retrieved chunks, average latency).
