# Engram

AI engineering knowledge assistant. Ingest docs, source files and public GitHub repositories, search them semantically, and ask questions answered by a tool-calling agent with verifiable citations.

- **Backend** — Python 3.12, FastAPI, SQLAlchemy (async), Alembic, LangChain, Qdrant, PostgreSQL
- **Worker** — Postgres-backed job queue (`SKIP LOCKED`), parse → chunk → embed → index
- **Frontend** — React, TypeScript, Vite, React Query

## Quick start

```bash
make setup        # creates backend/.env, then set OPENAI_API_KEY in it
make dev          # postgres, qdrant, api, worker, frontend
make seed         # optional: index sample docs
```

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API docs | http://localhost:8000/docs |
| Qdrant dashboard | http://localhost:6333/dashboard |

Any OpenAI-compatible endpoint works: set `OPENAI_BASE_URL`, `LLM_MODEL`, `EMBEDDING_MODEL` and `EMBEDDING_DIMENSIONS`.

## Commands

| Root | |
|---|---|
| `make dev` / `make up` / `make down` | run stack (foreground / background) / stop |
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
- [Backend module contracts](docs/backend-modules.md) — internal interfaces
- [PRD](docs/prd.md)
