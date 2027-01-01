# Engram

**Ask your own docs and code a question, and get an answer you can check.**

[![CI](https://github.com/FarhanNanoCoder/engram/actions/workflows/ci.yml/badge.svg)](https://github.com/FarhanNanoCoder/engram/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)
![Qdrant](https://img.shields.io/badge/Qdrant-vectors-dc244c)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/chat-citations-dark.png">
  <img src="docs/screenshots/chat-citations-light.png" alt="Engram answering a question about a codebase, with numbered citations and source chips">
</picture>

## What it is

Engram is an AI knowledge assistant for engineers. It indexes your documents and public GitHub repositories,
then a tool-using agent searches them and answers with citations that point to the file and lines. It runs
fully on your own machine with [Ollama](https://ollama.com), or uses hosted chat models through OpenRouter.

## Highlights

- **Agent loop, streamed live.** The backend drives tool calling (at most 5 rounds by default) and streams
  thinking, tool steps and answer text over Server-Sent Events. Stop at any time and the partial answer is kept.
- **Code-aware RAG with checkable citations.** Language-aware splitting for source, header-aware for Markdown,
  line numbers on every chunk. Markers that point to nothing are removed.
- **Memory for long chats.** A token-budgeted tail, a background model that writes thread memory, a code check
  for values it lost, and recall from Qdrant. In `make eval-memory`, 12 of 12 early details still reach the
  model on a 60-message chat (a last-10 window: 0), at about 3000 history tokens instead of 1150.
- **Artifacts.** The agent creates and versions HTML, SVG, Mermaid, Markdown and code, rendered in a sandboxed
  iframe with a Content Security Policy.
- **Remote MCP tools with sign-in.** Streamable HTTP or SSE servers, with headers or OAuth (PKCE and dynamic
  client registration through the MCP SDK, with Engram's own encrypted token store).
- **Local-first, tuned for RAM.** Small models name chats and write memory, the embedder runs with a 2048-token
  context (near 1 GB), and idle models unload.
- **Hardened by default.** Encrypted secrets, host and origin checks, body limits, escaped untrusted content.
- **Tested and explained.** 213 backend unit tests, CI on every push to `main`, and an interactive
  [architecture simulation](architecture-simulation/README.md).

## Features in pictures

<img src="docs/screenshots/thinking-trace-dark.png" alt="Expanded trace showing model thinking, a search_documentation tool call and the cited answer">

<sub><b>Watch it work.</b> Reasoning and tool calls, live and saved with the answer.</sub>

<table>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/context-panel-dark.png" alt="Context window panel showing tokens per category next to a chat"><br><sub><b>Context window.</b> What the model was sent, by category, plus thread memory status.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/model-picker.png" alt="Model picker with Local and OpenRouter providers and a source filter"><br><sub><b>Local or hosted.</b> Pick the model and what it may search.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/artifact-html.png" alt="HTML landing page artifact previewed in the app with a version menu"><br><sub><b>HTML artifacts.</b> Generated pages run in a sandbox, with versions.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/artifact-mermaid.png" alt="Mermaid sequence diagram artifact of a checkout flow"><br><sub><b>Diagrams.</b> Mermaid artifacts render in place.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/artifacts-library.png" alt="Artifacts library with search, type filters and thumbnails"><br><sub><b>Artifact library.</b> Search and filter everything the agent made.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/code-block-dark.png" alt="Long Python code block opened in a side panel"><br><sub><b>Long code</b> folds into a card and opens in a resizable panel.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/documents.png" alt="Documents page with an indexed GitHub repository and a Markdown file"><br><sub><b>Ingestion.</b> Upload files or point at a public GitHub repo.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/mcp-sidebar-dark.png" alt="MCP sidebar with a connected DeepWiki server and its three tools"><br><sub><b>Remote tools.</b> Connect MCP servers and switch each tool on or off.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/settings.png" alt="Settings page with local models and an OpenRouter key shown masked"><br><sub><b>Settings.</b> Local models, your own OpenRouter models, encrypted keys.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/architecture-simulation.png" alt="Architecture simulation stepping through a resumed chat"><br><sub><b>Architecture simulation.</b> Replays each flow step by step, no model needed.</sub></td>
</tr>
</table>

## Architecture

```mermaid
flowchart LR
    UI["Browser<br>React 19 SPA"] <-->|REST + SSE| API["FastAPI"]
    API --> LOOP["Agent loop"]
    LOOP --> LLM["Chat model<br>Ollama or OpenRouter"]
    LOOP --> MCP["Remote MCP servers"]
    LOOP --> EMB["Embedder<br>Ollama"]
    LOOP --> QD[("Qdrant<br>vectors, chunk text")]
    LOOP --> PG[("PostgreSQL<br>chats, memory, jobs")]
    API --> PG
    PG -->|job queue| W["Ingestion worker"]
    W --> GH["GitHub"]
    W --> EMB
    W --> QD
```

The API records work and serves chat. A separate worker parses, chunks and embeds, taking jobs from a queue
in Postgres. Go deeper in [architecture](docs/architecture.md), [the pipeline guide](docs/pipeline.md) and
[the ERD](docs/erd.md), or run `make sim` to watch the flows.

## Engineering decisions and trade-offs

| Decision | Why | Cost |
|---|---|---|
| Job queue in Postgres (`FOR UPDATE SKIP LOCKED`) | No broker to run, and several workers can share it | Workers poll |
| Native Ollama endpoints for embeddings and background jobs | They honour `num_ctx`, so small jobs stay small in RAM | A second API besides the OpenAI-compatible one |
| Message index in Qdrant stores no text, int8 vectors on disk | Postgres stays the only source of truth for messages | Recall needs a second read |
| A deterministic code check after memory updates | A small model can drop an exact value; code copies it back | More rules to maintain |
| Artifact frames never get `allow-same-origin` | Model-written HTML cannot reach the app's storage or API | It can still load some `https` resources ([limits](docs/architecture.md#artifact-content)) |
| Live turns held in a store outside React | Switching threads does not lose a stream | A reducer and store to keep in step with the events |
| Version check on memory edits (409 when stale) | A manual edit and the background update cannot silently overwrite each other | The user reloads and retries |

## Tech stack

| Layer | Tools |
|---|---|
| Backend | Python 3.12, FastAPI, Pydantic, async SQLAlchemy, Alembic, LangChain (agent and splitters), MCP SDK |
| Data | PostgreSQL 16, Qdrant |
| Models | Ollama (chat, embeddings, background), OpenRouter (optional chat and background) |
| Frontend | React 19, TypeScript, Vite, Tailwind, shadcn/ui, TanStack Query, Mermaid |
| Ops | Docker Compose, nginx (prod), GitHub Actions |

## Quick start

You need Docker, [Ollama](https://ollama.com) on the host (so it can use your GPU), and about 25 GB of free
RAM for the default local chat model. With less, chat through [OpenRouter](#using-openrouter); Ollama still
runs the much smaller embedding model.

```bash
git clone https://github.com/FarhanNanoCoder/engram.git
cd engram
make models   # pull the local chat, embedding, title and memory models
make dev      # create backend/.env, start the stack, print the URLs
```

Only using OpenRouter for chat? Run `ollama pull qwen3-embedding:0.6b` in place of `make models`.

Open http://localhost:5173, add a document (or run `make seed` for samples) and ask a question. API docs are
at http://localhost:8000/docs. On Linux, start Ollama with `OLLAMA_HOST=0.0.0.0` so the containers can reach it.

| Command | What it does |
|---|---|
| `make dev` / `make stop` | Start the stack / stop it and unload local models |
| `make ollama-stop` | Unload every Ollama model and quit the server |
| `make sim` | Architecture simulation on :5174 |
| `make test` | Backend unit tests and frontend checks, in Docker |
| `make eval` / `make eval-memory` | Retrieval and thread memory evaluations |
| `make prod` | Production build, frontend on :3000 |
| `make clean` | Stop and remove volumes. Deletes all your data |

Run `make help` for the rest. Settings live in `backend/.env`; see the
[configuration reference](docs/architecture.md#18-configuration).

### Using OpenRouter

Add your key on the Settings page (or set `OPENROUTER_API_KEY`), add any model by id under **OpenRouter
models**, then pick it at the top of the chat. See [model providers](docs/model-providers.md).

### Remote MCP servers

Press Ctrl/Cmd+Shift+M, add a server by URL, and press **Connect** if it asks you to sign in. Only connect
servers you trust. See [MCP servers](docs/mcp.md).

<details>
<summary>Run the app on your host instead of in Docker</summary>

Run `make setup`, switch `backend/.env` to its `local` section, start Ollama, then:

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

</details>

## Testing and quality

- **Backend:** 213 offline unit tests, ruff lint and format checks.
- **Frontend:** typecheck, lint, unit tests and production build.
- **Evaluations:** retrieval (Precision@K, Recall@K, MRR with a failing floor) and long-chat memory.
- **CI:** backend, frontend, simulation and Docker image jobs on every pull request and push to `main`.

## Documentation

| Document | Read this when... |
|---|---|
| [Architecture](docs/architecture.md) | you want the whole system, part by part. Start here |
| [ERD](docs/erd.md) | you want every table, column and relationship (Mermaid) |
| [Pipeline](docs/pipeline.md) | you want to follow a file and a question, step by step |
| [Streaming chat](docs/streaming.md) | you're working with the live event stream |
| [Model providers](docs/model-providers.md) | you're configuring Ollama, OpenRouter or embeddings |
| [MCP servers](docs/mcp.md) | you're connecting external tools |

## Security and limits

Engram is **single-user with no authentication**. Ports listen on `127.0.0.1` only, so don't expose it
publicly. The backend will call any MCP URL you enter, including internal addresses, and prompt-injection
defences lower the risk but don't remove it. Keys, MCP headers and tokens are encrypted; if you change
`SECRET_KEY`, enter them again. Local models can be slow, token counts are estimates, and only public
github.com repositories are supported. More in [security](docs/architecture.md#16-security) and
[known limits](docs/architecture.md#20-known-limits-and-next-steps).

## What I'd do next

- React artifacts, next to HTML, SVG and Mermaid.
- A stricter artifact CSP: drop the CDN allowances and block outside requests.
- OAuth client pre-registration, for providers that refuse dynamic registration (Figma does today).
- Score memory on answers by default, not only on whether the detail reaches the model.
- Authentication and multiple users, then hybrid search and a reranker.
