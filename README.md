# Engram

AI engineering knowledge assistant. Ingest docs, source files and public GitHub repositories, search them semantically, and ask questions answered by a tool-calling agent with verifiable citations.

- **Backend** — Python 3.12, FastAPI, SQLAlchemy (async), Alembic, LangChain, Qdrant, PostgreSQL
- **Worker** — Postgres-backed job queue (`SKIP LOCKED`), parse → chunk → embed → index
- **Frontend** — React, TypeScript, Vite, React Query

## Quick start

```bash
make models       # pull local models into Ollama (qwen3:30b-a3b, qwen3-embedding:0.6b)
make setup        # creates backend/.env (add OPENROUTER_API_KEY to enable OpenRouter)
make dev          # starts Ollama, runs the stack in the background, prints URLs
make seed         # optional: index sample docs
```

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API docs | http://localhost:8000/docs |
| Qdrant dashboard | http://localhost:6333/dashboard |

Chat runs on local Ollama models by default; open-weight OpenRouter models are selectable from the chat UI once `OPENROUTER_API_KEY` is set. Embeddings always use the configured `EMBEDDING_*` endpoint. Requires [Ollama](https://ollama.com) on the host. See [model providers](docs/model-providers.md).

## Commands

| Root | |
|---|---|
| `make dev` / `make stop` | start stack in background and print URLs / stop all services and unload local models |
| `make logs`, `make ps` | inspect |
| `make migrate`, `make seed`, `make eval` | migrations, sample data, retrieval evaluation |
| `make test` | backend unit tests + frontend typecheck/lint |
| `make prod` | production build, frontend on http://localhost:3000 |
| `make clean` | stop and remove volumes |

`backend/Makefile` and `frontend/Makefile` provide the same tasks for running on the host (`make -C backend run worker test`, `make -C frontend dev build`).

## Configuration

- `backend/.env` — single file with `local`, `dev` and `prod` sections; uncomment the one you need (`dev` is active by default for Docker).
- `frontend/.env.local`, `.env.development`, `.env.production` — API base URL per mode.

## Docs

- [Architecture](docs/architecture.md) — components, data model, pipeline, API
- [Model providers](docs/model-providers.md) — Ollama / OpenRouter chat, embeddings
- [Backend module contracts](docs/backend-modules.md) — internal interfaces
- [PRD](docs/prd.md)
