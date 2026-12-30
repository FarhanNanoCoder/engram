import type { TraceItem } from '../../../types/api';

/** "Thought for 34s · 3 tool calls" */
export function traceSummary(trace: TraceItem[]) {
  const tools = trace.filter((item) => item.type === 'tool').length;
  const seconds = Math.round(trace.reduce((total, item) => total + (item.duration_ms ?? 0), 0) / 1000);
  const parts = [];
  if (tools < trace.length) parts.push(seconds ? `Thought for ${seconds}s` : 'Thoughts');
  if (tools) parts.push(`${tools} tool call${tools === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
