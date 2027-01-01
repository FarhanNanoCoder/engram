import assert from 'node:assert/strict';
import { toStreamEvent } from '../../../api/sse.ts';
import { traceSummary } from '../trace/traceSummary.ts';
import type { ChatResponse, StreamEvent } from '../../../types/api';
import { applyEvent, endTurn, newTurn, replaceRetried, turnMessages } from './turnReducer.ts';

const run = (events: StreamEvent[], turn = newTurn({ message: 'q' }, 0)) =>
  events.reduce((state, event, position) => applyEvent(state, event, position * 1000), turn);

const toolStart: StreamEvent = { type: 'tool_start', id: 't1', tool: 'search', input: { query: 'x' }, step: 1 };

const mid = run([
  { type: 'start', conversation_id: 'c1', provider: 'ollama', model: 'm', created: true },
  { type: 'thinking', step: 1, delta: 'hm' },
  { type: 'thinking', step: 1, delta: 'm' },
  { type: 'answer', delta: 'let me look' },
  { type: 'answer_reset' },
  toolStart,
]);
assert.equal(mid.conversationId, 'c1');
assert.equal(mid.answer, '');
assert.deepEqual(
  mid.trace.map((item) => [item.type, item.duration_ms]),
  [
    ['thinking', 2000],
    ['tool', null],
  ],
);
assert.equal(mid.trace[0].type === 'thinking' && mid.trace[0].text, 'hmm\n\nlet me look');

const ended = run(
  [
    { type: 'tool_end', id: 't1', tool: 'search', status: 'completed', duration_ms: 5, error: null, summary: '2 hits', retrieved_chunks: 2 },
    { type: 'thinking', step: 2, delta: 'ok' },
    { type: 'answer', delta: 'A [1]' },
  ],
  mid,
);
assert.equal(ended.trace.length, 3);
assert.equal(ended.trace[1].type === 'tool' && ended.trace[1].summary, '2 hits');
assert.equal(ended.trace[2].duration_ms, 1000);
assert.equal(ended.answer, 'A [1]');

const stopped = endTurn(mid, 'stopped', 9000);
assert.equal(stopped.trace[1].type === 'tool' && stopped.trace[1].status, 'failed');
assert.equal(turnMessages(stopped)[1].meta?.stopped, true);

const response = { answer: 'clean', message_id: 'm1', sources: [], tool_executions: [], trace: [], stopped: false };
const done = run([{ type: 'done', response: response as unknown as ChatResponse }], ended);
assert.equal(done.status, 'done');
assert.deepEqual(turnMessages(done).map((message) => message.content), ['q', 'clean']);

const failed = run([{ type: 'error', detail: 'boom', status: 502 }], mid);
assert.deepEqual([failed.status, failed.error?.detail], ['error', 'boom']);

const retrying = newTurn({ conversation_id: 'c1', retry_message_id: 'a1' }, 4);
const thread = ['u1', 'a1', 'u2', 'a2'].map((id) => ({
  id,
  role: id.startsWith('u') ? ('user' as const) : ('assistant' as const),
  content: id,
  meta: null,
  created_at: 'then',
}));
const partial = endTurn(run([{ type: 'answer', delta: 'new' }], retrying), 'stopped', 1);
assert.deepEqual(
  replaceRetried(thread, partial).map((message) => [message.id, message.content, message.created_at]),
  [
    ['u1', 'u1', 'then'],
    ['a1', 'new', 'then'],
    ['u2', 'u2', 'then'],
    ['a2', 'a2', 'then'],
  ],
);
assert.equal(replaceRetried(thread, partial)[1].meta?.stopped, true);

assert.equal(traceSummary(ended.trace), 'Thought for 3s · 1 tool call');

const chart = { artifact_id: 'a1', version: 1, title: 'Chart', type: 'html', language: null, action: 'created' } as const;
const event = toStreamEvent('artifact', JSON.stringify(chart));
assert.deepEqual(event, { type: 'artifact', artifact: chart });
assert.equal(toStreamEvent('answer', '{"delta":"x"}').type, 'answer');
const withArtifact = run([event, { type: 'answer', delta: 'done' }]);
assert.deepEqual(turnMessages(withArtifact)[1].meta?.artifacts, [chart]);
assert.deepEqual(turnMessages(endTurn(withArtifact, 'stopped', 1))[1].meta?.artifacts, [chart]);
