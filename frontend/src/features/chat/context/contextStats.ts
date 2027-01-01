import type { ContextBreakdown, MessageOut } from '../../../types/api';

export const SEGMENTS: { key: keyof ContextBreakdown; label: string; color: string }[] = [
  { key: 'system', label: 'System', color: 'var(--ctx-system)' },
  { key: 'tool_definitions', label: 'Tool definitions', color: 'var(--ctx-tool-defs)' },
  { key: 'history', label: 'History', color: 'var(--ctx-history)' },
  { key: 'memory', label: 'Memory', color: 'var(--ctx-memory)' },
  { key: 'recalled', label: 'Recalled', color: 'var(--ctx-recalled)' },
  { key: 'artifacts', label: 'Artifacts', color: 'var(--ctx-artifacts)' },
  { key: 'user_message', label: 'User message', color: 'var(--ctx-user)' },
  { key: 'tool_calls', label: 'Tool calls', color: 'var(--ctx-tool-calls)' },
  { key: 'tool_results', label: 'Tool results', color: 'var(--ctx-tool-results)' },
  { key: 'completion', label: 'Completion', color: 'var(--ctx-completion)' },
];

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export const formatTokens = (value: number) => compact.format(value).replace('K', 'k');

export function formatPercent(value: number, total: number) {
  const percent = (value / total) * 100;
  return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
}

export function threadTotals(messages: Pick<MessageOut, 'role' | 'meta'>[]) {
  const totals = {
    turns: 0,
    promptTokens: 0,
    completionTokens: 0,
    retrievedChunks: 0,
    toolCalls: {} as Record<string, number>,
    averageLatencyMs: null as number | null,
  };
  let latency = 0;
  let measured = 0;
  for (const { role, meta } of messages) {
    if (role !== 'assistant') continue;
    totals.turns += 1;
    const metadata = meta?.metadata;
    if (!metadata) continue;
    measured += 1;
    latency += metadata.latency_ms;
    totals.promptTokens += metadata.prompt_tokens;
    totals.completionTokens += metadata.completion_tokens;
    totals.retrievedChunks += metadata.retrieval_count;
    for (const tool of metadata.tool_calls) {
      totals.toolCalls[tool] = (totals.toolCalls[tool] ?? 0) + 1;
    }
  }
  if (measured) totals.averageLatencyMs = latency / measured;
  return totals;
}
