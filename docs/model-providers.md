# Model providers

Engram runs chat against OpenAI-compatible endpoints, and embeddings through Ollama's native API by default. Two chat providers are supported and selectable per request from the UI; embeddings use one fixed provider (changing it requires re-indexing: search only sees points made by the current `EMBEDDING_MODEL`).

| Role | Default | Alternative |
|---|---|---|
| Chat | Ollama (local) `qwen3:30b-a3b` | OpenRouter: open-weight models, plus any model you add |
| Embeddings | Ollama (local) `qwen3-embedding:0.6b`, 1024 dims | any OpenAI-compatible `/v1/embeddings` |

Two small [background models](#background-models) name chats and write thread memory; `make models` pulls all four. Ollama runs natively on the host (Metal GPU); containers reach it at `http://host.docker.internal:11434`.

## Settings (`backend/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `LLM_PROVIDER` | `ollama` | default chat provider: `ollama` \| `openrouter` |
| `OLLAMA_BASE_URL` | `http://host.docker.internal:11434` | Ollama root (native API at `/api`, OpenAI-compatible at `/v1`) |
| `OLLAMA_CHAT_MODEL` | `qwen3:30b-a3b` | default local chat model |
| `OLLAMA_CONTEXT_LENGTH` | `32768` | context window for local models: used for the token budget and the UI. `make ollama` also starts Ollama with it |
| `OLLAMA_THINK` | `false` | append Qwen3 `/no_think` for hybrid builds (no effect on thinking-only builds) |
| `OPENROUTER_API_KEY` | empty | OpenRouter disabled when empty |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | |
| `OPENROUTER_CHAT_MODEL` | `qwen/qwen3-30b-a3b` | default OpenRouter chat model |
| `EMBEDDING_PROVIDER` | `ollama` | `ollama` calls native `/api/embed`; `openai` calls `{EMBEDDING_BASE_URL}/embeddings` |
| `EMBEDDING_BASE_URL` | `http://host.docker.internal:11434/v1` | a trailing `/v1` is dropped for the native call |
| `EMBEDDING_NUM_CTX` | `2048` | Ollama context for the embedder; `/v1` ignores it and loads 32k (~5.7 GB vs ~1.1 GB) |
| `TITLE_MODEL` | `qwen3:0.6b` | default [title model](#background-models) |
| `MEMORY_PROVIDER` | `ollama` | default provider of the memory model: `ollama` \| `openrouter` |
| `MEMORY_MODEL` | `qwen3:1.7b` | default [memory model](#background-models) |
| `MEMORY_NUM_CTX` | `8192` | smallest Ollama context for the memory model |
| `OLLAMA_KEEP_ALIVE` | `2m` | idle models unload after this; `make ollama` passes it to `ollama serve` |
| `EMBEDDING_API_KEY` | `ollama` | |
| `EMBEDDING_MODEL` | `qwen3-embedding:0.6b` | |
| `EMBEDDING_DIMENSIONS` | `1024` | must match the model |
| `LLM_TIMEOUT_SECONDS` | `180` | local models are slower |
| `CONTEXT_DEFAULT_TOKENS` | `32768` | window used when a model's window is unknown |
| `COMPLETION_RESERVE_TOKENS` | `2048` | room kept free for the answer |

See [architecture.md](architecture.md) for how providers fit into a chat turn.

## Background models

Two jobs run after an answer, each with its own model.

| Job | Default | What it does |
|---|---|---|
| `title` | local `qwen3:0.6b` | names a chat after its first answer |
| `memory` | local `qwen3:1.7b` | folds older messages into the [thread memory](pipeline.md#thread-memory) |

Pick them on the Settings page (**Background models**), local or OpenRouter. The choice is stored in the
`app_settings` table and overrides the env values.

```
GET | PUT /api/v1/settings/background-models
{ "title":  {"provider": "ollama", "model": "qwen3:0.6b"},
  "memory": {"provider": "ollama", "model": "qwen3:1.7b"} }
```

Saving an OpenRouter choice without a key is a 422. An empty `model` turns that model off (memory then
keeps only the values the code check finds).

**Local or OpenRouter.** Local keeps your chat on your machine and costs nothing. With OpenRouter, the
memory model receives your older messages and the title model your first question and answer, and paid
models bill for it. It needs no RAM, and a larger model writes better memory.

**RAM.** Both local calls use Ollama's native `/api/chat` with a small context and `keep_alive: 30s`, so
the models unload soon after the job. Titles use `num_ctx` 1024. Memory uses at least `MEMORY_NUM_CTX`
(8192) and grows in steps of 4096, up to 32768, when the input gets large. With `qwen3:1.7b` that is
about 2.4 GB of memory at 8192 against 5.2 GB at 32768. While it runs, the memory model sits in memory
next to the chat model; on a tight machine, choose OpenRouter for it.

If a model is missing or unreachable, chat is not affected: the title stays as your truncated question,
and the memory keeps its old content (plus any values the code check finds); the older messages stay
pending and the next turn retries.

## API

### `GET /api/v1/models`

```json
{
  "default_provider": "ollama",
  "providers": [
    {
      "id": "ollama",
      "label": "Local (Ollama)",
      "available": true,
      "error": null,
      "default_model": "qwen3:30b-a3b",
      "models": [
        { "id": "qwen3:30b-a3b", "name": "qwen3:30b-a3b", "context_length": 32768, "supports_tools": null, "free": true }
      ]
    },
    {
      "id": "openrouter",
      "label": "OpenRouter",
      "available": false,
      "error": "No OpenRouter API key configured — add one in Settings",
      "default_model": "qwen/qwen3-30b-a3b",
      "models": []
    }
  ]
}
```

- Ollama models: `GET {OLLAMA_BASE_URL}/api/tags`, excluding embedding models (name contains `embed`). Unreachable → `available: false`, `error` set.
- OpenRouter models: `GET {OPENROUTER_BASE_URL}/models`, kept only when the id's vendor prefix is an open-weight publisher (`qwen`, `meta-llama`, `deepseek`, `mistralai`, `google/gemma*`, `microsoft/phi*`, `nousresearch`, `moonshotai`, `z-ai`, `thudm`, `openai/gpt-oss*`, `nvidia`, `ibm-granite`, `allenai`) and `supported_parameters` contains `tools`. `free` = id ends with `:free` or prompt+completion price is 0. Sorted: free first, then name. Cached in-process for 10 minutes.

### `POST /api/v1/chat` additions

```
ChatRequest  + provider?: "ollama" | "openrouter"   (default LLM_PROVIDER)
             + model?: string (≤200)                 (default provider's default_model)
ChatMetadata + provider: string
```

Unknown provider, unavailable provider, or model not in that provider's list → 422 `{"detail": ...}`. The selected model is used for the whole turn, including `summarize_document` and `analyze_code` chains.

Qwen3 may emit `<think>…</think>`; it is shown as live thinking ([streaming.md](streaming.md)) and stripped from the final answer.

## Qdrant dimension changes

On startup `ensure_collection` (API and worker, and again before embedding) compares the collection's vector size with `EMBEDDING_DIMENSIONS`. Mismatch with zero points → collection recreated. Mismatch with points → startup error log and ingestion jobs fail with an explicit message; run `make clean` or re-create the collection and re-index.

## Provider credentials from the UI

API keys are entered in the frontend Settings page and stored in PostgreSQL, encrypted at rest. They are never returned by the API; only a masked preview (`sk-o…wxyz`).

- Table `provider_credentials`: `provider` (PK, string), `api_key_encrypted` (text), `created_at`, `updated_at`. Migration `0002_provider_credentials`.
- Encryption: Fernet, key derived as `urlsafe_b64encode(sha256(SECRET_KEY))`. `SECRET_KEY` is a required env var (`make setup` generates one). Rotating `SECRET_KEY` makes stored keys unreadable → treated as not configured, logged as a warning.
- Resolution order per provider: database key → env var (`OPENROUTER_API_KEY`) → not configured.
- Saving or deleting a key invalidates the OpenRouter model catalog cache and any cached chat model clients.
- Single-user MVP: no auth, so anyone with UI access can set or replace a key but never read it.

### Endpoints

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/settings/providers` | | `ProviderCredentialOut[]` |
| PUT | `/settings/providers/{provider}` | `{api_key: str (8..500)}` | `ProviderCredentialOut` (key verified first, 422 if rejected) |
| DELETE | `/settings/providers/{provider}` | | 204 |

```
ProviderCredentialOut { provider: "openrouter", configured: bool, source: "database"|"env"|null, api_key_preview: str|null, updated_at: datetime|null }
```

Only `openrouter` accepts a key (Ollama needs none) → other providers 404. Verification: `GET {OPENROUTER_BASE_URL}/key` with the key; 401/403 → 422 "OpenRouter rejected the API key"; network failure → 502.

## Custom OpenRouter models

Users add OpenRouter models by id from the UI (Settings → OpenRouter models), with an optional display name. Added models appear first in the chat model picker under OpenRouter.

- Allowed only when an OpenRouter key is configured (saved in Settings or `OPENROUTER_API_KEY`). Otherwise 422 "Add an OpenRouter API key first".
- The id is checked against OpenRouter's **full** model list (`GET {OPENROUTER_BASE_URL}/models`, cached 10 min, not the open-weight filter). Unknown id → 422 "Model not found on OpenRouter". Format: `vendor/name[:tag]`, max 200 chars.
- Stored capabilities from the catalog at add time: `context_length`, `supports_tools`, `supports_reasoning`, `free`. Refreshed whenever the catalog is fetched.
- Models without tool support still work: the backend runs `search_documentation` with the user message first (request scope applied), puts the results in context, and asks the model once without tools. The trace shows that search step. The UI marks such models "no tools".
- Reasoning models stream their thinking through the same `reasoning` path as other OpenRouter models. Models whose catalog entry says reasoning is off by default get `reasoning: {enabled: true}` (may bill tokens).
- `resolve(provider, model)` accepts a model if it is in the custom list or in the open-weight catalog. A custom model is accepted even while the catalog cannot be fetched.

Table `custom_models`: `id` (uuid), `provider` (`openrouter`), `model_id`, `display_name` (nullable), `context_length`, `supports_tools`, `supports_reasoning`, `free`, `created_at`, `updated_at`; unique (`provider`, `model_id`). Migration `0004_custom_models`.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/settings/models` | | `CustomModelOut[]` |
| POST | `/settings/models` | `{provider: "openrouter", model_id, display_name?}` | 201 `CustomModelOut` (409 if already added) |
| PATCH | `/settings/models/{id}` | `{display_name}` | `CustomModelOut` |
| DELETE | `/settings/models/{id}` | | 204 |

```
CustomModelOut { id, provider, model_id, display_name, context_length, supports_tools, supports_reasoning, free, created_at }
```

`GET /models`: each `ModelInfo` gains `custom: bool`, `display_name: str|null`, `supports_reasoning: bool|null`. For OpenRouter, custom models come first (`custom: true`), then the open-weight catalog without duplicates.

### Finding models (search instead of typing ids)

`GET /api/v1/settings/models/catalog?q=<text>&limit=20` searches OpenRouter's **full** catalog (cached, public, no key needed). Matching is case-insensitive over id and name; every whitespace/`-`/`/`-separated token of `q` must appear. Ranking: exact id, id prefix, name prefix, then free models first, then name. Empty `q` returns popular-first (free, tool-capable) results.

```
CatalogModelOut { id, name, description (≤200 chars), context_length, supports_tools, supports_reasoning, free, added: bool }
```

`POST /settings/models` with an unknown id answers 422 with up to 3 close matches in the message, e.g. `Model not found on OpenRouter. Did you mean: nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free?` (matching ignores case and common suffixes such as `-bf16`, `-fp8`, `-instruct`).

### One OpenRouter key

There is exactly one OpenRouter key. `ProviderCredentialOut.api_key_preview` is filled for both sources (`database` and `env`). The UI shows the configured key and offers **Replace** (saved key or none) and **Remove** (saved key only); there is no second-key form.

### Local (Ollama) models from the UI

The Local section works like the OpenRouter one: type an Ollama model name (e.g. `llama3.1:8b`) and an optional display name. Engram checks the model first and only downloads when you press **Download**.

**Inspect** — `GET /settings/models/ollama/inspect?name=<name>`:

```
OllamaModelInfo {
  name, installed: bool, available: bool,          # available = exists in the Ollama library
  size_bytes, parameters ("8.0B"), quantization ("Q4_K_M"), family,
  context_length, capabilities: str[] | null,       # from /api/show when installed
  fit: "good" | "tight" | "too_large" | "unknown", fit_reason: str,
  host_memory_gb: float | null
}
```

- Installed → details from `POST {OLLAMA_BASE_URL}/api/show` (`capabilities` such as `completion`, `tools`, `thinking`; `model_info["<arch>.context_length"]`) and size from `/api/tags`.
- Not installed → details from the public registry without downloading: `GET https://registry.ollama.ai/v2/library/<name>/manifests/<tag>` (namespaced: `/v2/<ns>/<name>/…`; default tag `latest`) gives layer sizes (model layer = download size), and the config blob `GET …/blobs/<digest>` gives `model_type` (parameters), `file_type` (quantization), `model_family`. 404 → `available: false`.
- **Fit for this device**: needed ≈ `size_bytes × 1.2` (weights plus runtime and context). `HOST_MEMORY_GB` (set by `make dev` from the host, since the container cannot see host RAM) is the budget: `good` if needed ≤ 60 % of it, `tight` ≤ 85 %, otherwise `too_large`; `unknown` without `HOST_MEMORY_GB`. `fit_reason` explains it in one sentence, e.g. "Needs about 5.9 GB of your 36 GB memory."
- Embedding-only models (no `completion` capability, or family/name says embed) are flagged; adding them → 422.

**Add** — `POST /settings/models` with `provider: "ollama"`, `model_id`, `display_name?`, `download?: bool`.
- Installed → saved `status: "ready"` with capabilities.
- Not installed and `download` false/absent → 409 "Model is not installed" (the UI shows the inspect card with a Download button).
- Not installed and `download: true` → saved `status: "pulling"`, the API streams `POST /api/pull` in the background and updates `pull_progress` (0–100), then `ready` (capabilities filled) or `error` with `pull_error`. Unknown in the library → 422 before saving. Ollama unreachable → 422 "Ollama is not running".
- `POST /settings/models/{id}/pull` retries a failed pull. On API start, leftover `pulling` rows become `error` "Download interrupted — retry". Deleting an entry never deletes the model from disk.

Models installed outside Engram still appear in the picker automatically. Custom entries add a display name and badges and come first under "Your models"; only `ready` ones are returned by `GET /models`.

`custom_models` gains `status` (`ready` | `pulling` | `error`, default `ready`), `pull_progress` (int, nullable), `pull_error` (text, nullable), `size_bytes` (bigint, nullable), `parameters` (text, nullable), `quantization` (text, nullable). Migration `0005_custom_model_status`. `CustomModelOut` adds these fields. The UI polls `GET /settings/models` every 1 s while any entry is `pulling`.
