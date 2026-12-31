import type { HistoryMessage, Scenario } from '../engine/types.ts';
import { CONVERSATION_ID as C, MODEL, SYSTEM_PROMPT, contextUsage, embedRequest, hit, hitTable, metadata, qdrantQuery, sse } from './common.ts';

const Q = 'And how long is that token valid?';
const ANSWER = 'Access tokens are JWTs signed with RS256 and expire after 15 minutes [1].';

/** m15..m24: the newest 10 of 24 saved messages, with estimated token counts (sum 4900). */
const WINDOW: [string, HistoryMessage['role'], string, number][] = [
  ['m15', 'user', 'How do we roll back a release?', 40],
  ['m16', 'assistant', 'Run meridianctl rollback <service> to redeploy the previous image [1]. …', 780],
  ['m17', 'user', 'And database migrations?', 35],
  ['m18', 'assistant', 'They are not rolled back, so keep them backward compatible [2]. …', 620],
  ['m19', 'user', 'What is cached, and for how long?', 30],
  ['m20', 'assistant', 'JWKS keys for 10 minutes, user profiles for 5 [1][3]. …', 900],
  ['m21', 'user', 'How does the rate limiter work?', 45],
  ['m22', 'assistant', 'A token bucket in Redis, updated atomically by a Lua script [1]. …', 1100],
  ['m23', 'user', 'Where is the access token validated?', 38],
  ['m24', 'assistant', 'Each service validates it itself in require_auth [1][2]. …', 1312],
];
const older: HistoryMessage = { role: 'user', text: 'm1 … m14 (14 older messages, not loaded)', state: 'not_sent' };
const strip = (t: string) => t.replace(/ ?\[\d+\]/g, '');
const history = (dropped: number): HistoryMessage[] => [
  older,
  ...WINDOW.map(([, role, text], i) => ({ role, text: strip(text), state: i < dropped ? ('dropped' as const) : undefined })),
];
const HITS = [hit(1, 'auth-service.md:14-17', 0.66), hit(2, 'token-validation.md:5-12', 0.47), hit(3, 'auth-service.md:25-28', 0.46), hit(4, 'token-validation.md:14-18', 0.41)];

export const resume: Scenario = {
  id: 'resume',
  group: 'Chat',
  title: 'Resume chat',
  blurb: '24 saved messages: memory window, token budget, oldest history dropped',
  contextWindow: 8192,
  tab: 'Context window',
  seed: [
    { op: 'insert', table: 'conversations', id: C, values: { id: C, title: 'Release and Auth Questions', user_id: null, updated_at: 'yesterday 17:20' } },
    ...[['m21', 'user'], ['m22', 'assistant'], ['m23', 'user'], ['m24', 'assistant']].map(([id, role]) => ({
      op: 'insert' as const,
      table: 'messages' as const,
      id,
      values: { id: `${id}…`, conversation_id: C, role, content: WINDOW.find((w) => w[0] === id)![2] },
    })),
  ],
  chat: [{ k: 'title', text: 'Release and Auth Questions' }, { k: 'history', messages: [older, ...WINDOW.map(([, role, text]) => ({ role, text }))] }],
  steps: [
    {
      id: 'send',
      phase: 'Request',
      title: 'Follow-up in an old chat',
      active: ['browser', 'api'],
      packet: { from: 'browser', to: 'api', label: 'POST /chat/stream' },
      explain: 'This request has a conversation_id. The model remembers nothing between calls, so Engram has to re-send the past itself. This example runs with OLLAMA_CONTEXT_LENGTH=8192 (the default is 32768) so the budget gets tight.',
      payload: [{ title: 'POST /api/v1/chat/stream', body: { message: Q, conversation_id: C, provider: 'ollama', model: MODEL } }],
      chat: [{ k: 'user', text: Q }],
    },
    {
      id: 'load',
      phase: 'Prepare',
      title: 'load_history: only the last 10 messages',
      active: ['api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: 'SELECT ... LIMIT 10' },
      explain: 'An unknown id would be a 404. Then the newest MEMORY_WINDOW_MESSAGES (10) rows are read and put oldest first. It is a count of messages, not tokens. The other 14 stay in the database and are not sent. The session is closed before the model runs.',
      payload: [
        {
          title: 'SQL',
          body: `SELECT * FROM messages
WHERE conversation_id = '${C}'
ORDER BY created_at DESC
LIMIT 10;            -- reversed afterwards

SELECT count(*) FROM messages WHERE conversation_id = '${C}';  -- 24`,
        },
      ],
      chat: [{ k: 'history', messages: [older, ...WINDOW.map(([, role, text]) => ({ role, text }))] }],
    },
    {
      id: 'clean',
      phase: 'Prepare',
      title: 'Strip old [n] markers and tool markup',
      active: ['api'],
      explain: 'Old [n] numbers pointed at an earlier turn’s sources, and some replies may hold raw tool-call text. Both are removed. Only the text of earlier questions and answers is re-sent: no old chunks, tool calls or sources.',
      payload: [
        { title: 'Saved content', body: 'Run meridianctl rollback <service> to redeploy the previous image [1].\n<tool_call>{"name": "search_documentation", ...}</tool_call>' },
        { title: 'Sent as history', body: 'Run meridianctl rollback <service> to redeploy the previous image.' },
      ],
      chat: [{ k: 'history', messages: history(0) }],
    },
    {
      id: 'prompt',
      phase: 'Prepare',
      title: 'Prompt: system + 10 history + question',
      active: ['api', 'browser'],
      packet: { from: 'api', to: 'browser', label: 'event: start' },
      explain: 'Budget = max(8192 - 2048, 8192 / 2) = 6144 tokens. Right now system + tools + history + question is 5703, so it still fits. Because the chat already exists, start says created: false.',
      payload: [
        { title: 'messages', body: [{ role: 'system', content: `${SYSTEM_PROMPT}\n/no_think` }, { role: 'user', content: 'How do we roll back a release?' }, { role: 'assistant', content: 'Run meridianctl rollback <service> ...' }, '... 8 more history messages ...', { role: 'user', content: Q }] },
        { title: 'SSE', body: sse('start', { conversation_id: C, provider: 'ollama', model: MODEL, created: false, retry_message_id: null }) },
      ],
      context: { system: 256, tool_definitions: 537, history: 4900, user_message: 10 },
    },
    {
      id: 'llm1',
      phase: 'Agent loop',
      title: 'The model resolves "that token"',
      active: ['agent', 'llm'],
      packet: { from: 'llm', to: 'agent', label: 'tool_call' },
      explain: 'The history is what makes "that token" mean the access token. The model writes a self-contained search query.',
      payload: [{ title: 'Model reply', body: { tool_calls: [{ id: 'call_91c2', name: 'search_documentation', args: { query: 'access token expiry lifetime' } }] } }, { title: 'SSE', body: sse('tool_start', { id: 'call_91c2', tool: 'search_documentation', input: { query: 'access token expiry lifetime' }, step: 0 }) }],
      context: { tool_calls: 12 },
      chat: [{ k: 'tool', id: 'call_91c2', name: 'search_documentation', input: 'access token expiry lifetime' }],
    },
    {
      id: 'embed',
      phase: 'Retrieval',
      title: 'Embed the new query',
      active: ['agent', 'embedder'],
      packet: { from: 'agent', to: 'embedder', label: 'query text' },
      explain: 'A follow-up usually needs a fresh search, because old chunks are not re-sent.',
      payload: [{ title: 'Ollama', body: embedRequest('access token expiry lifetime') }],
    },
    {
      id: 'search',
      phase: 'Retrieval',
      title: 'Search Qdrant; numbering restarts at 1',
      active: ['agent', 'qdrant'],
      packet: { from: 'agent', to: 'qdrant', label: 'vector, top 10' },
      explain: 'Source numbers belong to one answer only, so [1] now points at a different chunk than before.',
      payload: [{ title: 'Query', body: qdrantQuery }, { title: 'Results', body: hitTable(HITS) }],
    },
    {
      id: 'toolend',
      phase: 'Retrieval',
      title: 'Results push the input over budget',
      active: ['qdrant', 'agent'],
      packet: { from: 'qdrant', to: 'agent', label: '4 chunks' },
      explain: 'With the chunks added (larger than in the small sample docs), the next call would be 7195 tokens. That is 1051 over the 6144 budget.',
      payload: [{ title: 'SSE', body: sse('tool_end', { id: 'call_91c2', tool: 'search_documentation', status: 'completed', duration_ms: 385, error: null, summary: '4 chunks from 2 documents', retrieved_chunks: 4 }) }],
      context: { tool_results: 1480 },
      chat: [{ k: 'toolEnd', id: 'call_91c2', label: '4 chunks from 2 documents', ms: 385 }],
    },
    {
      id: 'fit',
      phase: 'Agent loop',
      title: 'Fit to budget: drop the oldest history',
      active: ['agent'],
      explain: 'Before every LLM call, the oldest history goes first, one message at a time, until the input fits. Four messages go (40 + 780 + 35 + 620 = 1475 tokens). Only if that was not enough would the largest tool results be shortened. The system prompt and your question are never cut.',
      payload: [{ title: 'fit(messages, tools, budget)', body: { budget: 6144, before: 7195, dropped_messages: 4, after: 5720, history_dropped: 4 } }],
      context: { history: 3425 },
      chat: [{ k: 'history', messages: history(4) }, { k: 'status', text: 'History: 6 of 24 messages sent' }],
    },
    {
      id: 'answer',
      phase: 'Agent loop',
      title: 'LLM call 2 answers',
      active: ['agent', 'llm', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'answer deltas' },
      explain: 'The trimmed input goes to the model, and the answer streams back.',
      payload: [{ title: 'SSE', body: sse('answer', { delta: ANSWER }) }],
      context: { completion: 18 },
      chat: [{ k: 'status', text: '' }, { k: 'answer', delta: ANSWER }],
    },
    {
      id: 'persist',
      phase: 'Save',
      title: 'Append two messages and the tool run',
      active: ['api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: '1 transaction' },
      explain: 'Rows 25 and 26 are added. The title stays: titles are only generated for the first answer. Note that history_messages_included is 6 of 24.',
      payload: [{ title: 'metadata.context', body: contextUsage(5738, 8192, 6, 24, 4) }],
      db: [
        { op: 'insert', table: 'messages', id: 'm25', values: { id: 'm25…', conversation_id: C, role: 'user', content: Q } },
        { op: 'insert', table: 'messages', id: 'm26', values: { id: 'm26…', conversation_id: C, role: 'assistant', content: ANSWER, meta: '{sources: [4], trace, metadata, stopped: false}' } },
        { op: 'insert', table: 'tool_executions', id: 't9', values: { id: 't9…', conversation_id: C, message_id: 'm26…', tool_name: 'search_documentation', input: { query: 'access token expiry lifetime' }, output_summary: '4 chunks from auth-service.md, token-validation.md', status: 'completed', duration_ms: 385 } },
        { op: 'update', table: 'conversations', id: C, values: { updated_at: 'today 10:44' } },
      ],
    },
    {
      id: 'done',
      phase: 'Save',
      title: 'Send "done"',
      active: ['api', 'browser'],
      packet: { from: 'api', to: 'browser', label: 'event: done' },
      explain: 'The Context panel in the app shows "History: 6 of 24 messages", so you can see that older turns were left out.',
      payload: [{ title: 'metadata', body: metadata({ retrieval_count: 4, latency_ms: 7200, retrieval_latency_ms: 385, context: contextUsage(5738, 8192, 6, 24, 4) }) }],
      chat: [{ k: 'final', text: ANSWER }, { k: 'sources', items: HITS }, { k: 'meta', text: `${MODEL} · 7.2 s · history 6 of 24` }],
    },
  ],
};
