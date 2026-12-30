import { formatDuration } from '../../../lib/format';
import type { MessageOut } from '../../../types/api';
import { formatTokens, threadTotals } from './contextStats';
import styles from './ThreadTotals.module.css';

export function ThreadTotals({ messages }: { messages: MessageOut[] }) {
  const totals = threadTotals(messages);
  const tools = Object.entries(totals.toolCalls);

  return (
    <dl className={styles.totals}>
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
        <div key={tool} className={styles.tool}>
          <dt>{tool}</dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  );
}
