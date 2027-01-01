import type { Scenario } from '../engine/types.ts';
import { CONVERSATION_ID as C, sse } from './common.ts';

const OLD = 'Tokens expire after one hour.';
const NEW = 'Access tokens expire after 15 minutes; refresh tokens after 30 days [1].';
const Q = 'How long is a token valid?';
const MODEL = 'qwen/qwen3-30b-a3b';
const history = [
  { role: 'user' as const, text: 'u1: What issues the tokens?' },
  { role: 'assistant' as const, text: 'a1: The auth-service.' },
];

export const retry: Scenario = {
  id: 'retry',
  group: 'Chat',
  title: 'Retry an answer',
  blurb: 'Same message id rewritten, with another provider',
  contextWindow: 40960,
  seed: [
    { op: 'insert', table: 'conversations', id: C, values: { id: C, title: 'Auth Tokens', updated_at: '09:10' } },
    ...(
      [
        ['u1', 'user', 'What issues the tokens?'],
        ['a1', 'assistant', 'The auth-service.'],
        ['u2', 'user', Q],
        ['a2', 'assistant', OLD],
        ['u3', 'user', 'And how do I log out?'],
        ['a3', 'assistant', 'POST /auth/logout.'],
      ] as const
    ).map(([id, role, content]) => ({ op: 'insert' as const, table: 'messages' as const, id, values: { id, role, content } })),
    { op: 'insert', table: 'tool_executions', id: 'old', values: { message_id: 'a2', tool_name: 'search_documentation', status: 'completed' } },
  ],
  chat: [{ k: 'title', text: 'Auth Tokens' }, { k: 'history', messages: history }, { k: 'user', text: Q }, { k: 'answer', delta: OLD }],
  steps: [
    {
      id: 'send',
      phase: 'Request',
      title: 'Click Retry on answer a2',
      active: ['browser', 'api'],
      packet: { from: 'browser', to: 'api', label: 'retry_message_id' },
      explain: 'Same route, but with retry_message_id and no message. The model picked right now is used, so you can retry with a different one. Here it is OpenRouter.',
      payload: [{ title: 'POST /api/v1/chat/stream', body: { conversation_id: C, retry_message_id: 'a2', provider: 'openrouter', model: MODEL } }],
    },
    {
      id: 'history',
      phase: 'Prepare',
      title: 'Ask u2 again, with the history before it',
      active: ['api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: 'load thread' },
      explain: 'The question before a2 is u2. History is only what came before u2 (same window of 10). u3 and a3 are left alone. The OpenRouter key saved in Settings (encrypted) is used, else OPENROUTER_API_KEY.',
      payload: [{ title: 'SSE', body: sse('start', { conversation_id: C, provider: 'openrouter', model: MODEL, created: false, retry_message_id: 'a2' }) }],
      context: { system: 380, tool_definitions: 1341, history: 12, user_message: 8 },
      chat: [{ k: 'clearReply' }, { k: 'status', text: `Retrying with ${MODEL}` }],
    },
    {
      id: 'loop',
      phase: 'Agent loop',
      title: 'Same agent loop: search, then answer',
      active: ['agent', 'llm', 'embedder', 'qdrant'],
      packet: { from: 'agent', to: 'llm', label: 'OpenRouter' },
      explain: 'Nothing about the loop is different. The embedding still happens locally with the same model. The window comes from the OpenRouter model’s context_length (40960 here is an example).',
      context: { tool_calls: 12, tool_results: 420, completion: 24 },
      chat: [
        { k: 'tool', id: 'r1', name: 'search_documentation', input: 'token lifetime' },
        { k: 'toolEnd', id: 'r1', label: '3 chunks from 1 documents', ms: 402 },
        { k: 'answer', delta: NEW },
      ],
    },
    {
      id: 'persist',
      phase: 'Save',
      title: 'Rewrite a2 in place',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'postgres', label: 'UPDATE a2' },
      explain: 'a2 keeps its id and gets new content and meta. Its old tool runs are deleted and the new ones inserted. No user message is added and the title is not touched. If the retry had failed, the old answer would stay.',
      payload: [{ title: 'SQL', body: `UPDATE messages SET content = ..., meta = ... WHERE id = 'a2';\nDELETE FROM tool_executions WHERE message_id = 'a2';\nINSERT INTO tool_executions (...) VALUES (...);\nUPDATE conversations SET updated_at = ...;` }],
      db: [
        { op: 'update', table: 'messages', id: 'a2', values: { content: NEW, meta: `{model: "${MODEL}", provider: "openrouter"}` } },
        { op: 'delete', table: 'tool_executions', id: 'old' },
        { op: 'insert', table: 'tool_executions', id: 'new', values: { message_id: 'a2', tool_name: 'search_documentation', status: 'completed', duration_ms: 402 } },
        { op: 'update', table: 'conversations', id: C, values: { updated_at: '10:50' } },
      ],
      chat: [{ k: 'final', text: NEW }, { k: 'sources', items: [{ n: 1, location: 'auth-service.md:14-17', score: 0.63 }] }, { k: 'meta', text: `${MODEL} · rewritten in place` }],
    },
  ],
};
