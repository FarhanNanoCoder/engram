# Engram

AI engineering knowledge assistant. Ingest docs, source files and public GitHub repositories, search them semantically, and ask a tool-calling agent that answers with citations. You can add remote MCP servers to give the agent more tools.

- **Backend**: Python 3.12, FastAPI, SQLAlchemy (async), Alembic, LangChain, PostgreSQL, Qdrant
- **Worker**: Postgres-backed job queue (`SKIP LOCKED`): parse, chunk, embed, index
- **Frontend**: React 19, TypeScript, Vite, Tailwind, shadcn/ui, React Query
- **Models**: local Ollama by default, open-weight OpenRouter models optional
- **Live thinking**: watch reasoning, tool steps and the answer stream in, and stop any time ([streaming](docs/streaming.md))
- **Custom models**: add any OpenRouter model by id on the Settings page

## Quick start

You need Docker and [Ollama](https://ollama.com) on the host.

```bash
make models   # pull qwen3:30b-a3b and qwen3-embedding:0.6b
make dev      # create backend/.env, start the stack in the background, print URLs
make seed     # optional: index sample docs
make stop     # stop everything, including local models in memory
```

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API docs | http://localhost:8000/docs |
| Qdrant dashboard | http://localhost:6333/dashboard |

To use OpenRouter, add your key on the Settings page (or set `OPENROUTER_API_KEY` in `backend/.env`).

On Linux, start Ollama with `OLLAMA_HOST=0.0.0.0` so the containers can reach it. For a real domain, add
it to `ALLOWED_HOSTS` and `CORS_ORIGINS`. All ports listen on `127.0.0.1` only.

## Commands

| Command | |
|---|---|
| `make logs`, `make ps` | inspect the stack |
| `make test` | backend unit tests, frontend typecheck, lint and tests (all in Docker) |
| `make eval` | retrieval evaluation |
| `make prod` | production build on http://localhost:3000 |
| `make clean` | stop and delete all data |

To run without Docker for the app itself, see [running without Docker](docs/architecture.md#running-without-docker).

## Docs

- [Architecture](docs/architecture.md): start here
- [Pipeline](docs/pipeline.md): how a file is indexed and a question is answered, step by step
- [Streaming chat](docs/streaming.md)
- [Model providers](docs/model-providers.md)
- [MCP servers](docs/mcp.md)
- [PRD](docs/prd.md)

Engram is single-user and has no authentication. Do not expose it to the internet. See [security](docs/architecture.md#16-security).
