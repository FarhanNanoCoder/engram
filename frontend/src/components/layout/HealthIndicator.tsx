import { useHealth } from '@/hooks/useHealth';
import { cn } from '@/lib/utils';
import type { Health } from '@/types/api';

function describe(health: Health) {
  const isUp = (value: string | boolean) => value === true || value === 'ok' || value === 'up';
  const down = [
    !isUp(health.database) && 'database',
    !isUp(health.qdrant) && 'qdrant',
    health.ollama !== undefined && !isUp(health.ollama) && 'ollama',
  ].filter(Boolean);
  if (down.length) return { tone: 'bg-warning', text: `Degraded: ${down.join(', ')}` };
  return { tone: 'bg-success', text: 'All systems up' };
}

export function HealthIndicator() {
  const { data, isError } = useHealth();
  let state = { tone: 'bg-muted-foreground', text: 'Checking API' };
  if (isError) state = { tone: 'bg-destructive', text: 'API unreachable' };
  else if (data) state = describe(data);

  return (
    <div className="text-muted-foreground flex items-center gap-2 px-3 py-1 text-xs" role="status" title={state.text}>
      <span className={cn('size-2 shrink-0 rounded-full', state.tone)} aria-hidden="true" />
      <span className="group-data-[collapsible=icon]:sr-only">{state.text}</span>
    </div>
  );
}
