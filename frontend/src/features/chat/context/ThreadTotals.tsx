import { formatDuration } from '@/lib/format';
import type { MessageOut } from '@/types/api';
import { formatTokens, threadTotals } from './contextStats';

export function ThreadTotals({ messages }: { messages: Pick<MessageOut, 'role' | 'meta'>[] }) {
  const totals = threadTotals(messages);
  const tools = Object.entries(totals.toolCalls);

  return (
    <dl className="[&_dt]:text-muted-foreground grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 tabular-nums [&_dd]:text-right">
      <dt>Turns</dt>
      <dd>{totals.turns}</dd>
      <dt>Tokens in / out</dt>
      <dd>
        {formatTokens(totals.promptTokens)} / {formatTokens(totals.completionTokens)}
      </dd>
      <dt>Retrieved chunks</dt>
      <dd>{totals.retrievedChunks}</dd>
      <dt>Average latency</dt>
      <dd>{totals.averageLatencyMs === null ? '–' : formatDuration(totals.averageLatencyMs)}</dd>
      <dt>Tool calls</dt>
      <dd>{tools.reduce((sum, [, count]) => sum + count, 0)}</dd>
      {tools.map(([tool, count]) => (
        <div key={tool} className="contents">
          <dt className="pl-3">{tool}</dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  );
}
