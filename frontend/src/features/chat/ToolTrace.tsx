import { formatDuration } from '../../lib/format';
import type { ToolExecutionInfo } from '../../types/api';
import styles from './ToolTrace.module.css';

export function ToolTrace({ executions }: { executions: ToolExecutionInfo[] }) {
  if (!executions.length) return null;
  return (
    <details className={styles.trace}>
      <summary>Tool executions ({executions.length})</summary>
      <ol>
        {executions.map((execution, position) => (
          <li key={position}>
            <code>{execution.tool}</code>{' '}
            <span className={execution.error ? styles.failed : styles.status}>{execution.status}</span>{' '}
            <span className="muted">{formatDuration(execution.duration_ms)}</span>
            <pre>{JSON.stringify(execution.input, null, 2)}</pre>
            {execution.error && <p className="error-text">{execution.error}</p>}
          </li>
        ))}
      </ol>
    </details>
  );
}
