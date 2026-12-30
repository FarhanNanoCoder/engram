import assert from 'node:assert/strict';
import type { ChatMetadata } from '../../../types/api';
import { formatPercent, formatTokens, threadTotals } from './contextStats.ts';

assert.equal(formatTokens(950), '950');
assert.equal(formatTokens(8400), '8.4k');
assert.equal(formatTokens(32768), '32.8k');
assert.equal(formatPercent(8400, 32768), '26%');
assert.equal(formatPercent(1, 32768), '<1%');
assert.equal(formatPercent(0, 32768), '0%');

const metadata = (latency_ms: number, tool_calls: string[]): ChatMetadata => ({
  model: 'm',
  retrieval_count: 2,
  tool_calls,
  latency_ms,
  llm_latency_ms: 0,
  retrieval_latency_ms: 0,
  prompt_tokens: 100,
  completion_tokens: 10,
  iterations: 1,
});

assert.deepEqual(
  threadTotals([
    { role: 'user', meta: null },
    { role: 'assistant', meta: { metadata: metadata(100, ['search', 'search']) } },
    { role: 'assistant', meta: null },
    { role: 'assistant', meta: { metadata: metadata(300, ['search', 'summarize']) } },
  ]),
  {
    turns: 3,
    promptTokens: 200,
    completionTokens: 20,
    retrievedChunks: 4,
    toolCalls: { search: 3, summarize: 1 },
    averageLatencyMs: 200,
  },
);
assert.equal(threadTotals([]).averageLatencyMs, null);
