import type { ContextUsage } from '../../../types/api';
import { formatTokens, SEGMENTS } from './contextStats';
import styles from './ContextBar.module.css';

export function ContextBar({ usage }: { usage?: ContextUsage | null }) {
  const scale = usage ? Math.max(usage.context_window ?? 0, usage.used_tokens) : 0;
  const summary = usage
    ? SEGMENTS.map(({ key, label }) => `${label} ${formatTokens(usage.breakdown[key] ?? 0)}`).join(', ')
    : 'empty';

  return (
    <div className={styles.bar} role="img" aria-label={`Context usage: ${summary}`}>
      {usage &&
        scale > 0 &&
        SEGMENTS.map(({ key, color }) => (
          <span
            key={key}
            style={{ width: `${((usage.breakdown[key] ?? 0) / scale) * 100}%`, background: color }}
          />
        ))}
    </div>
  );
}
