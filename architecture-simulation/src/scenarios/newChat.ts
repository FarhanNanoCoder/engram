import type { Scenario } from '../engine/types.ts';
import {
  AUTH_HITS,
  CONVERSATION_ID as C,
  MODEL,
  SOURCE_BLOCKS,
  SYSTEM_PROMPT,
  TITLE_MODEL,
  TOOLS,
  contextUsage,
  embedRequest,
  hitTable,
  metadata,
  qdrantQuery,
  searchTool,
  sse,
} from './common.ts';

const Q = 'Where is the access token validated?';
const NOW = '10:42:03';
const A1 = 'Every backend service validates access tokens itself, in the `require_auth` middleware [1]. ';
const A2 =
  'It reads the Bearer header, looks up the public key by `kid` in the JWKS document, verifies the RS256 signature, then checks `exp`, `nbf`, `iss` and `aud` with 30 seconds of clock skew [2].';
const trace = [
  { type: 'tool', id: 'call_7f3a', tool: 'search_documentation', status: 'completed', duration_ms: 412, input: { query: 'where is the access token validated' }, summary: '5 chunks from 2 documents' },
];

export const newChat: Scenario = {
  id: 'new-chat',
  group: 'Chat',
  title: 'New chat',
  blurb: 'First question: conversation, tool call, RAG, citations, save, title',
  contextWindow: 32768,
  chat: [{ k: 'title', text: 'New chat' }],
  steps: [
    {
      id: 'send',
      phase: 'Request',
      title: 'You press Enter',
      active: ['browser', 'api'],
      packet: { from: 'browser', to: 'api', label: 'POST /chat/stream' },
      explain: 'The browser sends your question and the picked model. There is no conversation_id yet, so this is a new chat. The reply stays open and streams back as Server-Sent Events.',
      payload: [{ title: 'POST /api/v1/chat/stream', body: { message: Q, provider: 'ollama', model: MODEL } }],
      chat: [
        { k: 'user', text: Q },
        { k: 'status', text: `Thinking with ${MODEL}` },
      ],
    },
    {
      id: 'resolve',
      phase: 'Prepare',
      title: 'Pick provider, model and context window',
      active: ['api', 'llm'],
      packet: { from: 'api', to: 'llm', label: 'is the model there?' },
      explain: 'The API checks the model is in the provider’s live list (Ollama is asked every time). If it is not, the turn stops with 422. Engram never swaps providers for you. It also looks up the context window and whether the model can call tools.',
      payload: [
        {
          title: 'Resolved',
          body: { provider: 'ollama', model: MODEL, context_window: 32768, supports_tools: true },
        },
      ],
    },
    {
      id: 'tools',
      phase: 'Prepare',
      title: 'Build the tool list',
      active: ['api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: 'read mcp_servers' },
      explain: 'Eight built-in tools plus the tools of any connected MCP server, read from the cached list in Postgres. No network call to MCP servers happens here. This example has none.',
      payload: [{ title: 'Offered tools', body: TOOLS.join('\n') }],
      context: { tool_definitions: 1341 },
    },
    {
      id: 'prompt',
      phase: 'Prepare',
      title: 'Assemble the prompt',
      active: ['api'],
      explain: 'A system prompt, no history (it is a new chat) and your question. Because OLLAMA_THINK is false, /no_think is added to the system prompt. Tool definitions are sent next to the messages, but still use context space.',
      payload: [
        {
          title: 'messages',
          body: [
            { role: 'system', content: `${SYSTEM_PROMPT}\n/no_think` },
            { role: 'user', content: Q },
          ],
        },
        { title: 'tools (first of 8)', body: searchTool },
      ],
      context: { system: 383, user_message: 7 },
    },
    {
      id: 'start',
      phase: 'Prepare',
      title: 'Create the conversation, send "start"',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'browser', label: 'event: start' },
      explain: 'A streamed new chat is created early and committed, so the browser can open its URL at once. The title is just the first 60 characters of your question for now. If the turn fails, this empty chat is deleted.',
      payload: [
        { title: 'SQL', body: `INSERT INTO conversations (id, title, user_id)\nVALUES ('${C}', '${Q}', NULL);\nCOMMIT;` },
        { title: 'SSE', body: sse('start', { conversation_id: C, provider: 'ollama', model: MODEL, created: true, retry_message_id: null }) },
      ],
      db: [{ op: 'insert', table: 'conversations', id: C, values: { id: C, title: Q, user_id: null, created_at: NOW, updated_at: NOW } }],
      chat: [{ k: 'title', text: Q }],
    },
    {
      id: 'llm1',
      phase: 'Agent loop',
      title: 'LLM call 1 (with tools)',
      active: ['agent', 'llm'],
      packet: { from: 'agent', to: 'llm', label: 'messages + tools' },
      explain: 'First the input is fitted to the budget (32768 - 2048 = 30720 tokens). It is tiny, so nothing is trimmed. No database connection is held while the model works.',
      payload: [{ title: 'Call settings', body: { temperature: 0.1, timeout_seconds: 180, max_retries: 2, stream: true, budget_tokens: 30720, iteration: '1 of 5' } }],
    },
    {
      id: 'toolcall',
      phase: 'Agent loop',
      title: 'The model asks to search',
      active: ['llm', 'agent', 'browser'],
      packet: { from: 'llm', to: 'agent', label: 'tool_call' },
      explain: 'Instead of answering, the model replies "run search_documentation with this query". The backend runs the loop, so it can bound it and record every step. The browser shows a step with a spinner.',
      payload: [
        { title: 'Model reply', body: { role: 'assistant', content: '', tool_calls: [{ id: 'call_7f3a', name: 'search_documentation', args: { query: 'where is the access token validated' } }] } },
        { title: 'SSE', body: sse('tool_start', { id: 'call_7f3a', tool: 'search_documentation', input: { query: 'where is the access token validated' }, step: 0 }) },
      ],
      context: { tool_calls: 14 },
      chat: [{ k: 'tool', id: 'call_7f3a', name: 'search_documentation', input: 'where is the access token validated' }],
    },
    {
      id: 'embed',
      phase: 'Retrieval',
      title: 'Embed the query',
      active: ['agent', 'embedder'],
      packet: { from: 'agent', to: 'embedder', label: 'query text' },
      explain: 'The query becomes 1024 numbers with the same embedding model used at ingestion. A different model would draw a different "map", and the comparison would mean nothing.',
      payload: [{ title: 'Ollama', body: embedRequest('where is the access token validated') }],
    },
    {
      id: 'search',
      phase: 'Retrieval',
      title: 'Search Qdrant',
      active: ['agent', 'qdrant'],
      packet: { from: 'agent', to: 'qdrant', label: 'vector, top 10' },
      explain: 'Qdrant returns the nearest chunks scoring at least 0.3, at most 10. Chunks that mostly repeat each other (over 50% shared lines) are dropped, then the best 5 are kept. Scores are examples.',
      payload: [
        { title: 'Query', body: qdrantQuery },
        { title: 'Results kept', body: hitTable(AUTH_HITS) },
      ],
    },
    {
      id: 'toolend',
      phase: 'Retrieval',
      title: 'Chunks go back into the context',
      active: ['qdrant', 'agent', 'browser'],
      packet: { from: 'qdrant', to: 'agent', label: '5 chunks' },
      explain: 'Each chunk becomes a numbered <source> block (up to 6000 tokens per search; a block that does not fit is skipped whole). The blocks are the tool result the model will read.',
      payload: [
        { title: 'ToolMessage', body: SOURCE_BLOCKS },
        { title: 'SSE', body: sse('tool_end', { id: 'call_7f3a', tool: 'search_documentation', status: 'completed', duration_ms: 412, error: null, summary: '5 chunks from 2 documents', retrieved_chunks: 5 }) },
      ],
      context: { tool_results: 506 },
      chat: [{ k: 'toolEnd', id: 'call_7f3a', label: '5 chunks from 2 documents', ms: 412 }],
    },
    {
      id: 'llm2',
      phase: 'Agent loop',
      title: 'LLM call 2: answer starts streaming',
      active: ['agent', 'llm', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'event: answer' },
      explain: 'The model now sees system, question, its own tool request and the result. It writes the answer, citing sources as [n]. Each piece is forwarded as an answer event.',
      payload: [{ title: 'SSE', body: sse('answer', { delta: A1 }) }],
      chat: [{ k: 'answer', delta: A1 }],
    },
    {
      id: 'answer',
      phase: 'Agent loop',
      title: 'The answer finishes',
      active: ['llm', 'agent', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'answer deltas' },
      explain: 'No more tool calls, so the loop ends after 2 iterations. The text on screen is still raw: the [n] markers become clickable only after cleanup.',
      payload: [{ title: 'SSE', body: sse('answer', { delta: A2 }) }],
      chat: [{ k: 'answer', delta: A2 }],
    },
    {
      id: 'curate',
      phase: 'Save',
      title: 'Clean the answer and measure context',
      active: ['api'],
      explain: 'Thinking tags are stripped and any [n] that points to no source is removed. The source list is built by the backend from search results, so a source is never invented. Token counts are tiktoken estimates of the largest call, plus the answer.',
      payload: [{ title: 'Context usage', body: contextUsage(2323, 32768, 0, 0, 5) }],
      context: { completion: 72 },
      chat: [{ k: 'sources', items: AUTH_HITS }],
    },
    {
      id: 'persist',
      phase: 'Save',
      title: 'Save everything in one commit',
      active: ['api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: '1 transaction' },
      explain: 'The conversation row is locked, then the question, the answer (with sources, trace and metadata in meta) and one row per tool run are written and committed together.',
      payload: [
        {
          title: 'SQL',
          body: `SELECT ... FROM conversations WHERE id = '${C}' FOR UPDATE;
INSERT INTO messages (conversation_id, role, content, meta) VALUES (..., 'user', ...);
INSERT INTO messages (conversation_id, role, content, meta) VALUES (..., 'assistant', ...);
INSERT INTO tool_executions (conversation_id, message_id, tool_name, input,
                             output_summary, status, error, duration_ms) VALUES (...);
UPDATE conversations SET updated_at = ... WHERE id = '${C}';
COMMIT;`,
        },
      ],
      db: [
        { op: 'insert', table: 'messages', id: 'm1', values: { id: 'm1…', conversation_id: C, role: 'user', content: Q, meta: {}, created_at: '10:42:11.001' } },
        {
          op: 'insert',
          table: 'messages',
          id: 'm2',
          values: {
            id: 'm2…',
            conversation_id: C,
            role: 'assistant',
            content: A1 + A2,
            meta: {
              sources: '[5 sources: document, location, score, first 300 chars]',
              tool_executions: '[search_documentation]',
              metadata: '{provider, model, latency_ms, iterations: 2, context}',
              trace: '[tool: search_documentation]',
              stopped: false,
            },
            created_at: '10:42:11.002',
          },
        },
        {
          op: 'insert',
          table: 'tool_executions',
          id: 't1',
          values: { id: 't1…', conversation_id: C, message_id: 'm2…', tool_name: 'search_documentation', input: { query: 'where is the access token validated' }, output_summary: '5 chunks from auth-service.md, token-validation.md', status: 'completed', error: null, duration_ms: 412 },
        },
        { op: 'update', table: 'conversations', id: C, values: { updated_at: '10:42:11' } },
      ],
    },
    {
      id: 'done',
      phase: 'Save',
      title: 'Send "done"',
      active: ['api', 'browser'],
      packet: { from: 'api', to: 'browser', label: 'event: done' },
      explain: 'done carries the cleaned answer, sources and metadata. The browser swaps it in for the streamed text and the [n] markers turn into buttons.',
      payload: [
        { title: 'SSE', body: sse('done', { response: { conversation_id: C, message_id: 'm2…', answer: A1 + A2, sources: '[5]', tool_executions: '[1]', metadata: metadata({ context: contextUsage(2323, 32768, 0, 0, 5) }), trace, stopped: false } }) },
      ],
      chat: [
        { k: 'final', text: A1 + A2 },
        { k: 'meta', text: `${MODEL} · 8.5 s · 2 iterations · 5 chunks` },
      ],
    },
    {
      id: 'reload',
      phase: 'Background',
      title: 'Browser reloads the chat',
      active: ['browser', 'api', 'postgres'],
      packet: { from: 'browser', to: 'api', label: 'GET /conversations/{id}' },
      explain: 'The browser renders from the saved meta, so a page refresh shows exactly the same thing, steps included.',
      payload: [{ title: 'Request', body: `GET /api/v1/conversations/${C}` }],
    },
    {
      id: 'title-llm',
      phase: 'Background',
      title: 'Name the chat with a small model',
      active: ['api', 'llm'],
      packet: { from: 'api', to: 'llm', label: TITLE_MODEL },
      explain: 'Only after the first answer of a chat. It runs as a background task, so done never waits for it. By default it is a small local model; Settings can point it at OpenRouter.',
      payload: [
        {
          title: 'POST {OLLAMA_BASE_URL}/api/chat',
          body: {
            model: TITLE_MODEL,
            messages: [{ role: 'user', content: 'Name this chat in 3 to 6 words ... Question: <first 1000 chars> Context from the answer: <first 300 chars> Title:' }],
            stream: false,
            think: false,
            keep_alive: '30s',
            options: { num_ctx: 1024, num_predict: 24, temperature: 0.2 },
          },
        },
      ],
    },
    {
      id: 'title-db',
      phase: 'Background',
      title: 'Replace the placeholder title',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'postgres', label: 'new title' },
      explain: 'The title is replaced only if it is still the placeholder. The browser reloads the chat list 3 s and 10 s after done to pick it up. If Ollama is down, the truncated question stays.',
      payload: [{ title: 'SQL', body: `UPDATE conversations SET title = 'Access Token Validation'\nWHERE id = '${C}';  -- only if title still equals the placeholder` }],
      db: [{ op: 'update', table: 'conversations', id: C, values: { title: 'Access Token Validation' } }],
      chat: [{ k: 'title', text: 'Access Token Validation' }],
    },
  ],
};

