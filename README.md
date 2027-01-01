# Engram

**Ask your own docs and code a question, and get an answer you can check.**

[![CI](https://github.com/FarhanNanoCoder/engram/actions/workflows/ci.yml/badge.svg)](https://github.com/FarhanNanoCoder/engram/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/python-3.12-blue)
![React 19](https://img.shields.io/badge/react-19-61dafb)

Every team has knowledge scattered across design notes, READMEs, PDFs and source code. Finding the
right paragraph is slow, and a chatbot that guesses is worse than no answer.

Engram is a small knowledge assistant for engineers. You give it your files and public GitHub
repositories. It indexes them, you search them or ask about them, and an agent answers with citations
that point to the file and lines it used. It runs on your own machine, with local models by default.

## What you can do

- **Ingest your material.** Upload PDFs, Markdown, text and source files, or index a public GitHub repo.
- **Search by meaning.** Find the right passage even when you don't remember the exact words.
- **Ask questions.** A tool-calling agent searches, reads, and answers with `[n]` citations you can open.
- **Watch it think.** Reasoning, tool steps and the answer stream in live. You can stop at any time.
- **Make artifacts.** Pages, SVG images, mermaid diagrams, documents and code files open in a side panel,
  keep every version, and are searchable in an Artifacts library (`/artifacts`, `/artifacts/:id`).
- **Keep long chats.** Older turns are summarized into a thread memory you can read and edit, and relevant
  old messages are recalled word for word from Postgres. In `make eval-memory`, 12 of 12 early details
  stay reachable on a 60-message chat (the old last-10 window: 0), at about 3000 history tokens instead of
  1150.
- **Pick your model.** Local Ollama by default, or OpenRouter, including models you add yourself.
- **Add more tools.** Connect remote MCP servers, with OAuth sign-in or headers, and the agent can use their tools too.
- **See the context window.** A panel shows how much was history, tool results, answer and free space.
- **Keep keys safe.** API keys, MCP headers and sign-in tokens are encrypted before they are stored.

The interface is React 19 with shadcn/ui and Nunito Sans, teal on a dark navy base. Dark is the default.
New chats name themselves, answers can be retried or copied, and long code blocks open in a resizable
side panel.

## How it works

```
                                +---------------------------+
                                |          Browser          |
                                +-------------+-------------+
                                              |
                                +-------------v-------------+
                                |  frontend (React 19 SPA)  |  dev :5173, prod :3000
                                +-------------+-------------+
                                              | REST, chat streams over SSE
                                +-------------v-------------+      +------------------------+
                                |   backend API (FastAPI)   +----->| OpenRouter (optional)  |
                                |           :8000           +----->| Remote MCP servers     |
                                +----+-----------------+----+----->| GitHub                 |
                                     |                 |           | Ollama on host :11434  |
                              +------v------+   +------v------+    +------------------------+
                              |  Postgres   |   |   Qdrant    |                 ^
                              | facts, jobs |   |  vectors    |                 |
                              +------^------+   +------^------+                 |
                                     |                 |                        |
                                +----+-----------------+----+                   |
                                |  worker: parse, chunk,    +-------------------+
                                |  embed, index             +-----> GitHub (repo downloads)
                                +---------------------------+
```

The API handles requests and the chat. A separate worker does the slow part of ingestion, taking jobs
from a queue kept in Postgres. Postgres holds the facts (documents, jobs, chats), and Qdrant holds the
vectors and the chunk text.

### The journey of one question

```
  your question
        |
        v
  agent (chat model) <----------------------+
        |                                   |
        +-- needs information? --> tool: search, summarize, analyze code, or MCP
        +-- something to keep? --> tool: create or update an artifact
        |
        v
  answer with [n] citations --> you

  thinking, tool steps and answer text stream to the browser while this happens
```

The model decides which tool to call, reads what comes back, and may search again, for at most five
rounds by default. Citations come only from retrieved chunks, never from text the model made up, and
markers that point to nothing are removed. The full story is in [the pipeline guide](docs/pipeline.md).

Want to see it move? `make sim` opens a scripted [architecture simulation](architecture-simulation/README.md), no models needed.

## Quick start

### You need

- Docker
- [Ollama](https://ollama.com), installed on the host (not in Docker, so it can use your GPU)
- About 25 GB of free RAM for the default local models. If you don't have that, chat through
  [OpenRouter](#using-openrouter) instead. Ollama still runs the embedding model, which is much smaller.

### Run it

```bash
git clone https://github.com/FarhanNanoCoder/engram.git
cd engram
make models   # pull qwen3:30b-a3b (chat), qwen3-embedding:0.6b (embeddings), qwen3:0.6b (titles), qwen3:1.7b (memory)
make dev      # create backend/.env, start the stack, print the URLs
```

If you only plan to chat through OpenRouter, you can skip the large download and run
`ollama pull qwen3-embedding:0.6b` in place of `make models`.

Then open http://localhost:5173. Upload a document on the Documents page (or run `make seed` to index
some sample docs), and ask a question in Chat.

When you're done, `make stop` shuts everything down and unloads the local models from memory.

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API docs | http://localhost:8000/docs |
| Qdrant dashboard | http://localhost:6333/dashboard |

**On Linux**, start Ollama with `OLLAMA_HOST=0.0.0.0` so the containers can reach it.

## Using OpenRouter

1. Add your API key on the Settings page, or set `OPENROUTER_API_KEY` in `backend/.env`. A key saved
   in Settings wins over the one in the environment.
2. Under **OpenRouter models** in Settings, add any model by its id, for example
   `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`, with an optional display name.
3. Pick it in the model picker at the top right of the chat. Your own models are listed first.

The picker also lists open-weight models that support tools. Added models without tool support still
work: Engram searches your docs first and hands the results to the model. Embeddings stay on Ollama
unless you change them in the config. More in [model providers](docs/model-providers.md).

## Remote MCP servers

Open the MCP panel from the button in the left sidebar footer, or press Ctrl/Cmd+Shift+M. Add a server
by URL (streamable HTTP or SSE), with headers if it needs them, and switch its tools on or off.
If a server asks you to sign in, press **Connect**
([how it works](docs/pipeline.md#part-c-signing-in-to-an-mcp-server-oauth)).
Only connect servers you trust. Details in [MCP servers](docs/mcp.md).

## Commands

| Command | What it does |
|---|---|
| `make setup` | Create `backend/.env` from the example, with a random `SECRET_KEY` |
| `make models` | Pull the default local Ollama models |
| `make ollama` | Start Ollama on the host if it is not running |
| `make dev` | Build and start the stack in the background, then print URLs |
| `make stop` | Stop all services and unload local models from memory |
| `make ollama-stop` | Unload every loaded Ollama model and quit the Ollama server |
| `make logs` | Tail logs |
| `make ps` | Show service status |
| `make restart` | Restart api and worker (the worker has no hot reload) |
| `make migrate` | Apply database migrations |
| `make seed` | Index sample documents |
| `make eval` | Run retrieval evaluation |
| `make eval-memory` | Run the thread memory evaluation |
| `make test` | Run backend unit tests and frontend checks, in Docker |
| `make shell` | Open a shell in the backend container |
| `make prod` | Run the production build (frontend on :3000) |
| `make prod-down` | Stop the production stack |
| `make clean` | Stop the stack and remove volumes. This deletes all your data |

## Configuration

Backend settings live in `backend/.env`. `make setup` (or `make dev`) creates it from
`backend/.env.example`, which has three sections: `local` (app running on your host), `dev`
(Docker Compose, active by default) and `prod`. Keep exactly one uncommented.

| Variable | Default | What it's for |
|---|---|---|
| `SECRET_KEY` | required | Encrypts stored keys. `make setup` generates one |
| `LLM_PROVIDER` | `ollama` | Default chat provider: `ollama` or `openrouter` |
| `OLLAMA_CHAT_MODEL` | `qwen3:30b-a3b` | Default local chat model |
| `OLLAMA_CONTEXT_LENGTH` | `32768` | Context window for local models |
| `OPENROUTER_API_KEY` | empty | Optional, can be set in the UI instead |
| `OPENROUTER_CHAT_MODEL` | `qwen/qwen3-30b-a3b` | Default OpenRouter model |
| `TITLE_MODEL` | `qwen3:0.6b` | Small local model that names new chats |
| `MEMORY_PROVIDER` | `ollama` | Who writes thread memory: `ollama` or `openrouter` |
| `MEMORY_MODEL` | `qwen3:1.7b` | Model for thread memory. Settings overrides this and `TITLE_MODEL` |
| `HISTORY_TAIL_RATIO` | `0.3` | Share of the input budget for recent messages kept word for word |
| `OLLAMA_KEEP_ALIVE` | `2m` | Idle local models unload after this |
| `EMBEDDING_PROVIDER` | `ollama` | `ollama` (native API) or `openai` (any `/v1` endpoint) |
| `EMBEDDING_NUM_CTX` | `2048` | Context for the embedder, keeps its memory small |
| `EMBEDDING_MODEL` | `qwen3-embedding:0.6b` | Changing it means re-indexing everything |
| `EMBEDDING_DIMENSIONS` | `1024` | Must match the embedding model |
| `PUBLIC_API_URL` | `http://localhost:8000` | Where your browser reaches the API; MCP sign-in returns here |
| `GITHUB_TOKEN` | empty | Optional, sent only when downloading a repo archive |

The frontend reads `frontend/.env` (app name), `.env.development` and `.env.production`
(`VITE_API_BASE_URL`). Those values end up in the browser, so never put secrets there.

The full list is in the [configuration reference](docs/architecture.md#18-configuration).

## Project layout

```
engram/
  backend/
    app/
      api/          routes and request middleware
      agents/       orchestrator, agent loop, tools, providers, citations
      ingestion/    parsers, chunkers, embedding, GitHub sources
      retrieval/    Qdrant store, retriever, context building
      mcp/          remote MCP client and service
      workers/      ingestion worker
      core/  db/  schemas/
    tests/          unit tests and retrieval evaluation
  frontend/
    src/
      pages/        chat, artifacts, documents, ingestion, search, settings
      features/     chat, artifacts, documents, ingestion, search, settings, mcp
      components/   app widgets, shadcn/ui, layout
      hooks/  api/  lib/  types/
  docs/             how it all works
  docker-compose.yml, docker-compose.prod.yml, Makefile
```

## Development

Run the checks the easy way:

```bash
make test
```

It runs the backend unit tests, then the frontend typecheck, lint and tests, all in Docker.

CI runs on every pull request and on pushes to `main`:

- **Backend**: ruff lint, ruff format check, unit tests
- **Frontend**: typecheck, lint, tests, build
- **Docker**: the backend image and the production frontend image build (nothing is pushed)

If you'd rather run the app on your host, keep only Postgres and Qdrant in Docker. Run `make setup`,
switch `backend/.env` to its `local` section, start Ollama, then:

```bash
make -C backend install
make -C backend infra      # Postgres (on 5433) and Qdrant
make -C backend migrate
make -C backend run        # API on :8000
make -C backend worker     # second terminal
make -C frontend install
make -C frontend dev       # third terminal, :5173
```

Switch back to the `dev` section before you use `make dev` again.

## Documentation

| Document | Read this when... |
|---|---|
| [Architecture](docs/architecture.md) | you want the whole system, part by part. Start here |
| [ERD](docs/erd.md) | you want every table, column and relationship (Mermaid) |
| [Pipeline](docs/pipeline.md) | you want to follow a file and a question, step by step |
| [Streaming chat](docs/streaming.md) | you're working with the live event stream |
| [Model providers](docs/model-providers.md) | you're configuring Ollama, OpenRouter or embeddings |
| [MCP servers](docs/mcp.md) | you're connecting external tools |
| [PRD](docs/prd.md) | you want to know what Engram set out to be |

## Security notes

Please read this before you put Engram anywhere but your own machine.

- It is **single-user and has no authentication**. Anyone who can reach the API can do anything.
- Ports listen on `127.0.0.1` only. **Don't expose it publicly** without adding authentication first.
- API keys, MCP headers and sign-in tokens are encrypted at rest and never returned in full. If you change
  `SECRET_KEY`, you'll need to enter them again.
- The backend will call any MCP URL you enter, including internal addresses.
- HTML artifacts run in a sandboxed frame with no access to the app, but they can load some things over
  `https` ([details](docs/architecture.md#artifact-content)).
- Defences against prompt injection lower the risk, but don't remove it.

More in the [security section](docs/architecture.md#16-security).

## Known limits and what's next

- One user, no login.
- Local models can be slow. Streaming shows progress, but doesn't make them faster.
- Only public repositories on github.com, with size limits.
- Token counts are estimates.
- Citations use line numbers. PDF page numbers aren't stored.

Ideas for later: hybrid keyword search, a reranker, authentication and multiple users, an allowlist for
MCP URLs, and OpenTelemetry export. The longer list is in
[known limits](docs/architecture.md#20-known-limits-and-next-steps).
