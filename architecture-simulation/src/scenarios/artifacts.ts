import type { Scenario } from '../engine/types.ts';
import { CONVERSATION_ID as C, MODEL, SYSTEM_PROMPT, sse } from './common.ts';

const Q1 = 'Make me an HTML pricing page with Starter, Pro and Team plans.';
const Q2 = 'Set the Pro plan to $29 and mark it most popular.';
const A1 = 'Done. The pricing page has three plans and a monthly / yearly switch.';
const A2 = 'Updated: Pro is now $29 and carries a "Most popular" badge.';
const ID = 'e02f73ba…';
const TITLE = 'Pricing Page';
const V1 = '<!doctype html><style>…</style><h2>Starter $9</h2><h2>Pro $19</h2>… [2140 characters]';
const V2 = '<!doctype html><style>…</style><h2>Starter $9</h2><h2>Pro $29 · Most popular</h2>… [2260 characters]';
const ref = (version: number, action: 'created' | 'updated') => ({ artifact_id: ID, version, title: TITLE, type: 'html', language: null, action });
const LIST = `Artifacts in this chat:\n- ${ID} · ${TITLE} · html · v1`;

export const artifacts: Scenario = {
  id: 'artifacts',
  group: 'Tools',
  title: 'Artifacts',
  blurb: 'Create an HTML page, open it in the panel, then save a v2',
  contextWindow: 32768,
  chat: [{ k: 'title', text: 'New chat' }],
  steps: [
    {
      id: 'send',
      phase: 'Request',
      title: 'Ask for an HTML page',
      active: ['browser', 'api', 'postgres'],
      packet: { from: 'browser', to: 'api', label: 'POST /chat/stream' },
      explain: 'A new chat is created and committed before the model runs, because artifacts are stored under its id.',
      payload: [
        { title: 'POST /api/v1/chat/stream', body: { message: Q1, provider: 'ollama', model: MODEL } },
        { title: 'SSE', body: sse('start', { conversation_id: C, provider: 'ollama', model: MODEL, created: true, retry_message_id: null }) },
      ],
      db: [{ op: 'insert', table: 'conversations', id: C, values: { id: C, title: Q1 } }],
      chat: [{ k: 'title', text: Q1 }, { k: 'user', text: Q1 }, { k: 'status', text: `Thinking with ${MODEL}` }],
    },
    {
      id: 'prompt',
      phase: 'Prepare',
      title: 'The prompt offers three artifact tools',
      active: ['api', 'agent', 'llm'],
      packet: { from: 'agent', to: 'llm', label: 'messages + tools' },
      explain: 'create_artifact, update_artifact and get_artifact are built-ins. The system prompt asks the model to put substantial outputs in an artifact instead of the answer.',
      payload: [{ title: 'messages', body: [{ role: 'system', content: `${SYSTEM_PROMPT}\n/no_think` }, { role: 'user', content: Q1 }] }],
      context: { system: 383, tool_definitions: 1341, user_message: 15 },
    },
    {
      id: 'create-call',
      phase: 'Agent loop',
      title: 'The model calls create_artifact',
      active: ['llm', 'agent', 'browser'],
      packet: { from: 'llm', to: 'agent', label: 'tool_call' },
      explain: 'The whole page is a tool argument, so it counts as tool calls in the context. The trace only keeps the first 500 characters of it.',
      payload: [{ title: 'SSE', body: sse('tool_start', { id: 'call_a1', tool: 'create_artifact', input: { title: TITLE, type: 'html', content: V1 }, step: 0 }) }],
      context: { tool_calls: 610 },
      chat: [{ k: 'tool', id: 'call_a1', name: 'create_artifact', input: TITLE }],
    },
    {
      id: 'create-rows',
      phase: 'Tool run',
      title: 'Insert the artifact and version 1',
      active: ['agent', 'postgres'],
      packet: { from: 'agent', to: 'postgres', label: '2 rows' },
      explain: 'Content is checked first: not empty, at most ARTIFACT_MAX_BYTES, not cut off. Both rows are committed in the tool’s own session. message_id is still empty because the answer does not exist yet.',
      payload: [{ title: 'SQL', body: 'INSERT INTO artifacts (conversation_id, title, type, current_version, size_bytes) ...;\nINSERT INTO artifact_versions (artifact_id, version, content) VALUES (..., 1, ...);\nCOMMIT;' }],
      db: [
        { op: 'insert', table: 'artifacts', id: ID, values: { id: ID, conversation_id: C, message_id: null, title: TITLE, type: 'html', current_version: 1, size_bytes: 2140 } },
        { op: 'insert', table: 'artifact_versions', id: 'v1', values: { artifact_id: ID, version: 1, content: V1, message_id: null } },
      ],
    },
    {
      id: 'event',
      phase: 'Tool run',
      title: 'The "artifact" event puts a card in the chat',
      active: ['agent', 'api', 'browser'],
      packet: { from: 'api', to: 'browser', label: 'event: artifact' },
      explain: 'Right after tool_end the stream names what was written. The browser shows a card and refreshes its artifact lists. The content is not in the event.',
      payload: [
        { title: 'SSE', body: sse('tool_end', { id: 'call_a1', tool: 'create_artifact', status: 'completed', duration_ms: 18, error: null, summary: `Created artifact ${ID} v1: ${TITLE}`, retrieved_chunks: 0 }) },
        { title: 'SSE', body: sse('artifact', ref(1, 'created')) },
      ],
      context: { tool_results: 30 },
      chat: [{ k: 'toolEnd', id: 'call_a1', label: `${TITLE} v1`, ms: 18 }, { k: 'card', title: TITLE, sub: 'HTML' }],
    },
    {
      id: 'answer1',
      phase: 'Agent loop',
      title: 'A short answer follows',
      active: ['agent', 'llm', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'answer deltas' },
      explain: 'The model describes the page without repeating it.',
      payload: [{ title: 'SSE', body: sse('answer', { delta: A1 }) }],
      context: { completion: 18 },
      chat: [{ k: 'answer', delta: A1 }],
    },
    {
      id: 'persist1',
      phase: 'Save',
      title: 'Save, and link the artifact to the answer',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'postgres', label: '1 transaction' },
      explain: 'The messages are written, then message_id is set on the artifact and on the version this turn wrote. meta.artifacts keeps the cards after a reload.',
      payload: [{ title: 'SQL', body: "INSERT INTO messages ... ;\nUPDATE artifacts SET message_id = 'm2' WHERE id = ...;\nUPDATE artifact_versions SET message_id = 'm2' WHERE artifact_id = ... AND version = 1;\nCOMMIT;" }],
      db: [
        { op: 'insert', table: 'messages', id: 'm1', values: { id: 'm1…', role: 'user', content: Q1 } },
        { op: 'insert', table: 'messages', id: 'm2', values: { id: 'm2…', role: 'assistant', content: A1, meta: { artifacts: [ref(1, 'created')] } } },
        { op: 'update', table: 'artifacts', id: ID, values: { message_id: 'm2…' } },
        { op: 'update', table: 'artifact_versions', id: 'v1', values: { message_id: 'm2…' } },
      ],
      chat: [{ k: 'final', text: A1 }],
    },
    {
      id: 'open',
      phase: 'View',
      title: 'Open the card: the panel renders it',
      active: ['browser', 'api', 'postgres'],
      packet: { from: 'browser', to: 'api', label: 'GET /artifacts/{id}' },
      explain: 'The panel fetches the content and shows HTML in an iframe with sandbox="allow-scripts" and a strict Content-Security-Policy. It cannot reach the app or its API.',
      payload: [{ title: 'Request', body: `GET /api/v1/artifacts/${ID}?version=1\n\n-> {content, version: 1, versions: [{version: 1, message_id: "m2…"}]}` }],
      chat: [{ k: 'panel', title: TITLE, version: 1, lines: ['Starter · $9', 'Pro · $19', 'Team · $49'] }],
    },
    {
      id: 'send2',
      phase: 'Request',
      title: 'Ask for a change',
      active: ['browser', 'api', 'agent', 'llm'],
      packet: { from: 'agent', to: 'llm', label: 'with artifact list' },
      explain: 'History is message text only, so the page itself is not re-sent. A short list of this chat’s artifacts (newest 20) tells the model what it can open.',
      payload: [{ title: 'System message', body: LIST }],
      context: { history: 40, artifacts: 50, user_message: 14, tool_calls: 0, tool_results: 0, completion: 0 },
      chat: [
        { k: 'history', messages: [{ role: 'user', text: Q1 }, { role: 'assistant', text: `${A1} [card: ${TITLE} v1]` }] },
        { k: 'clearReply' },
        { k: 'user', text: Q2 },
      ],
    },
    {
      id: 'get',
      phase: 'Tool run',
      title: 'get_artifact reads the current content',
      active: ['agent', 'postgres'],
      packet: { from: 'postgres', to: 'agent', label: 'v1 content' },
      explain: 'An update replaces the whole content, so the model reads it first. The tools only open artifacts of this chat.',
      payload: [{ title: 'Tool call', body: { name: 'get_artifact', args: { artifact_id: ID } } }],
      context: { tool_calls: 30, tool_results: 610 },
      chat: [
        { k: 'tool', id: 'call_a2', name: 'get_artifact', input: TITLE },
        { k: 'toolEnd', id: 'call_a2', label: `${TITLE} v1`, ms: 9 },
      ],
    },
    {
      id: 'update',
      phase: 'Tool run',
      title: 'update_artifact adds version 2',
      active: ['llm', 'agent', 'postgres'],
      packet: { from: 'agent', to: 'postgres', label: 'v2 row' },
      explain: 'The artifact row is locked so two updates cannot take the same number. Version 1 stays as it was. Content that still carries the "cut to fit the context window" mark is rejected.',
      payload: [{ title: 'SSE', body: sse('tool_start', { id: 'call_a3', tool: 'update_artifact', input: { artifact_id: ID, content: V2 }, step: 0 }) }],
      context: { tool_calls: 660 },
      db: [
        { op: 'insert', table: 'artifact_versions', id: 'v2', values: { artifact_id: ID, version: 2, content: V2, message_id: null } },
        { op: 'update', table: 'artifacts', id: ID, values: { current_version: 2, size_bytes: 2260 } },
      ],
      chat: [{ k: 'tool', id: 'call_a3', name: 'update_artifact', input: TITLE }],
    },
    {
      id: 'event2',
      phase: 'Tool run',
      title: 'A second card, v2',
      active: ['agent', 'api', 'browser'],
      packet: { from: 'api', to: 'browser', label: 'event: artifact' },
      explain: 'The same event with action "updated".',
      payload: [{ title: 'SSE', body: sse('artifact', ref(2, 'updated')) }],
      context: { tool_results: 640 },
      chat: [{ k: 'toolEnd', id: 'call_a3', label: `${TITLE} v2`, ms: 14 }, { k: 'card', title: TITLE, sub: 'HTML · v2 · updated' }],
    },
    {
      id: 'persist2',
      phase: 'Save',
      title: 'Link v2, switch versions in the panel',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'postgres', label: '1 transaction' },
      explain: 'The new answer becomes the message_id of the artifact and of version 2. Version 1 still points at the first answer, and the panel can show either.',
      db: [
        { op: 'insert', table: 'messages', id: 'm3', values: { id: 'm3…', role: 'user', content: Q2 } },
        { op: 'insert', table: 'messages', id: 'm4', values: { id: 'm4…', role: 'assistant', content: A2, meta: { artifacts: [ref(2, 'updated')] } } },
        { op: 'update', table: 'artifacts', id: ID, values: { message_id: 'm4…' } },
        { op: 'update', table: 'artifact_versions', id: 'v2', values: { message_id: 'm4…' } },
      ],
      context: { completion: 16 },
      chat: [
        { k: 'answer', delta: A2 },
        { k: 'panel', title: TITLE, version: 2, lines: ['Starter · $9', 'Pro · $29 · Most popular', 'Team · $49'] },
      ],
    },
  ],
};
