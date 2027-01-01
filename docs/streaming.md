# Streaming chat

`POST /api/v1/chat/stream` runs the same agent turn as `POST /api/v1/chat`, but sends progress as it happens: thinking, tool calls, answer text. The thinking and the step timeline are saved with the assistant message, so history shows them too. Thinking is never sent back to the model.

## Request

Same body as `/chat` (`ChatRequest`). Response is `text/event-stream`. The browser reads it with `fetch` + `ReadableStream` (EventSource cannot POST).

Each event:

```
event: <type>
data: <json>

```

A comment line `: ping` is sent every 15 s while idle. Response headers include `Cache-Control: no-cache` and `X-Accel-Buffering: no`.

## Events, in order

| Event | Data | When |
|---|---|---|
| `start` | `{conversation_id, provider, model, created: bool, retry_message_id}` | first (a turn that fails during setup sends only `error`). A new conversation is created up front so the UI can navigate at once |
| `thinking` | `{step: int, delta: str}` | reasoning tokens. `step` increases each time a new thinking block starts (one per LLM call that reasons) |
| `tool_start` | `{id, tool, input, step}` | the model asked for a tool; `id` = tool call id |
| `tool_end` | `{id, tool, status: "completed"\|"failed", duration_ms, error, summary, retrieved_chunks}` | tool finished |
| `artifact` | `{artifact_id, version, title, type, language, action: "created"\|"updated"}` | right after the `tool_end` of a `create_artifact` or `update_artifact` that succeeded. The rows are already saved. The content is not sent; read it with `GET /artifacts/{artifact_id}` |
| `answer` | `{delta: str}` | answer tokens of the current LLM call |
| `answer_reset` | `{}` | text streamed as answer for the current LLM call was not the answer: the call requested tools, or a `</think>` arrived for an implicit opening tag. That text moves into the latest thinking block (the UI drops it from the answer) |
| `done` | `{response: ChatResponse}` | final, cleaned answer (citations fixed, `<think>` stripped), sources, tool executions, metadata. The UI replaces streamed text with `response.answer` |
| `error` | `{detail: str, status: int}` | the turn failed; nothing more follows |

`ChatResponse` gains `trace: TraceItem[]` and `stopped: bool`.

```
TraceItem = { type: "thinking", step: int, text: str, duration_ms: int }
          | { type: "tool", id, tool, status, duration_ms, input, error, summary }
```

`trace` is the ordered timeline of the turn. It is persisted in the assistant message `meta.trace`; `meta.stopped` marks a stopped turn.

`meta.artifacts` is the list of `artifact` event payloads of the turn, so the cards come back after a reload. For `create_artifact` and `update_artifact`, `input.content` in `tool_start`, the trace and `tool_executions` is cut to 500 characters.

## Chat titles

There is no title event. After the first answer of a chat, a background task renames it ([pipeline](pipeline.md#step-14-naming-the-chat-agentstitlespy)). The UI reloads the chat list 3 s and 10 s after `done` to pick it up.

## Thinking sources

| Provider | Where reasoning arrives |
|---|---|
| Ollama (Qwen3 and other thinking models) | separate reasoning field in the stream if present, otherwise inline `<think>…</think>` in content (the opening tag may be implicit). Split incrementally; tags can be split across chunks |
| OpenRouter | `reasoning` delta field for reasoning models |
| OpenRouter models with reasoning off by default | same, after Engram sends `reasoning: {enabled: true}` (may bill tokens) |
| Models that don't reason | no `thinking` events |

A model without tool support gets one forced `search_documentation` step (`id` = `forced_search`, `step` = 0) before its only LLM call.

## Stop and disconnect

The client aborts the fetch (Stop button, Esc, or closing the tab). The server notices the disconnect, cancels the LLM call or tool, and saves what it has: the user message, and an assistant message with the partial answer, trace and `meta.stopped = true`. A stopped turn with no answer text is saved as `_(stopped)_`. A stop before the run begins saves nothing from the turn. A disconnect while the finished turn is being written does not interrupt the write.

If the turn fails with `error` and the conversation was created by this turn and holds no messages, it is deleted.

## Non-streaming `/chat`

Unchanged contract. It runs the same code with a no-op event sink, so it also saves `trace`.

## Retry a response

Every assistant message can be regenerated in place.

- `ChatRequest` gains `retry_message_id?: uuid` (an assistant message id). When set, `conversation_id` is required, `message` may be omitted (it is ignored), and provider/model/scope come from the request, so a retry can use a different model.
- The turn re-asks the user message that precedes that assistant message. History = messages **before** that user message (same memory window rules). Later messages in the thread are left untouched.
- On success the assistant message is updated in place (`content`, `meta`), its old `tool_executions` are replaced, and no new user message is created. The message id stays the same.
- Errors and Stop behave as for a normal turn; a failed or stopped retry leaves the original answer unchanged (a stopped retry with partial text does replace it, marked `stopped`).
- Works on `/chat` and `/chat/stream`. `start` gains `retry_message_id` (null for normal turns). Unknown id or an id from another conversation → 404; a user message id → 422.
