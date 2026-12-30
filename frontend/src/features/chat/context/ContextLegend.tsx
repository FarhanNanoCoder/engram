import type { ContextUsage } from '@/types/api';
import { formatPercent, formatTokens, SEGMENTS } from './contextStats';

export function ContextLegend({ usage }: { usage: ContextUsage }) {
  const { context_window: window, used_tokens: used, breakdown } = usage;
  const rows = SEGMENTS.map(({ key, label, color }) => ({ label, color, tokens: breakdown[key] ?? 0 }));
  if (window) {
    rows.push({ label: 'Free space', color: 'var(--ctx-free)', tokens: Math.max(window - used, 0) });
  }

  return (
    <ul className="flex flex-col gap-1" aria-label="Context breakdown">
      {rows.map(({ label, color, tokens }) => (
        <li key={label} className="flex items-center gap-2 tabular-nums">
          <span className="size-2 shrink-0 rounded-full border" style={{ background: color }} aria-hidden="true" />
          <span className="flex-1">{label}</span>
          <span>{formatTokens(tokens)}</span>
          {window && <span className="text-muted-foreground min-w-9 text-right">{formatPercent(tokens, window)}</span>}
        </li>
      ))}
    </ul>
  );
}
