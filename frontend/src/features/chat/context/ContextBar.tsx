import type { ContextUsage } from '@/types/api';
import { formatTokens, SEGMENTS } from './contextStats';

export function ContextBar({ usage }: { usage?: ContextUsage | null }) {
  const scale = usage ? Math.max(usage.context_window ?? 0, usage.used_tokens) : 0;
  const summary = usage
    ? SEGMENTS.map(({ key, label }) => `${label} ${formatTokens(usage.breakdown[key] ?? 0)}`).join(', ')
    : 'empty';

  return (
    <div className="flex h-2.5 overflow-hidden rounded-full bg-(--ctx-free)" role="img" aria-label={`Context usage: ${summary}`}>
      {SEGMENTS.map(({ key, color }) => (
        <span
          key={key}
          className="transition-[width] duration-200"
          style={{ width: `${scale ? ((usage?.breakdown[key] ?? 0) / scale) * 100 : 0}%`, background: color }}
        />
      ))}
    </div>
  );
}
