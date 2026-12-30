import { useEffect, useRef } from 'react';
import { formatScore } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Source } from '@/types/api';

export function SourceCard({ source, activation }: { source: Source; activation: number }) {
  const active = activation > 0;
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!activation) return;
    ref.current?.querySelector('details')?.setAttribute('open', '');
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activation]);

  return (
    <li
      ref={ref}
      className={cn('rounded-lg border px-3 py-2 wrap-anywhere transition-colors', active && 'border-primary bg-primary/10')}
      aria-current={active}
    >
      <div className="flex justify-between gap-3 text-xs">
        <strong>
          [{source.index}] {source.document}
        </strong>
        <span className="text-muted-foreground shrink-0">score {formatScore(source.relevance_score)}</span>
      </div>
      <code className="text-muted-foreground font-mono text-xs">{source.location}</code>
      <details open={active || undefined}>
        <summary className="text-link cursor-pointer text-xs">Snippet</summary>
        <pre className="bg-background mt-2 overflow-auto rounded-md border p-2 font-mono text-xs">{source.snippet}</pre>
      </details>
    </li>
  );
}
