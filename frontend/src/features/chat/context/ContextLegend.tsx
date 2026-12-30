import type { ContextUsage } from '../../../types/api';
import { formatPercent, formatTokens, SEGMENTS } from './contextStats';
import styles from './ContextLegend.module.css';

export function ContextLegend({ usage }: { usage: ContextUsage }) {
  const { context_window: window, used_tokens: used, breakdown } = usage;
  const rows = SEGMENTS.map(({ key, label, color }) => ({ label, color, tokens: breakdown[key] ?? 0 }));
  if (window) {
    rows.push({ label: 'Free space', color: 'var(--ctx-free)', tokens: Math.max(window - used, 0) });
  }

  return (
    <ul className={styles.legend} aria-label="Context breakdown">
      {rows.map(({ label, color, tokens }) => (
        <li key={label} className={styles.row}>
          <span className={styles.dot} style={{ background: color }} aria-hidden="true" />
          <span className={styles.label}>{label}</span>
          <span>{formatTokens(tokens)}</span>
          {window && <span className={styles.percent}>{formatPercent(tokens, window)}</span>}
        </li>
      ))}
    </ul>
  );
}
