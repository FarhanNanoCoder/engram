import { Check, ChevronRight, LoaderCircle, Wrench, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useElapsed } from '@/hooks/useElapsed';
import { formatDuration } from '@/lib/format';
import type { TraceItem } from '@/types/api';

type Tool = Extract<TraceItem, { type: 'tool' }>;

function preview(input: Record<string, unknown>) {
  const value = input.query ?? Object.values(input).find((entry) => typeof entry === 'string');
  return typeof value === 'string' ? value : '';
}

export function ToolStep({ item }: { item: Tool }) {
  const running = item.status === 'running';
  const elapsed = useElapsed(running ? item.startedAt : undefined);
  const [Icon, color] = running
    ? [LoaderCircle, 'text-link animate-spin']
    : item.status === 'failed'
      ? [X, 'text-destructive']
      : [Check, 'text-success'];

  return (
    <Collapsible className="bg-background/60 rounded-lg border text-xs">
      <CollapsibleTrigger className="group hover:bg-accent/60 focus-visible:ring-ring flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left outline-none focus-visible:ring-2">
        <Wrench className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
        <code className="shrink-0 font-mono font-medium">{item.tool}</code>
        {item.tool.startsWith('mcp_') && (
          <Badge variant="outline" className="text-link">
            MCP
          </Badge>
        )}
        <span className="text-muted-foreground min-w-0 flex-1 truncate">{preview(item.input)}</span>
        <Icon className={`size-3.5 shrink-0 ${color}`} aria-label={item.status} />
        <span className="text-muted-foreground shrink-0 tabular-nums">
          {formatDuration(item.duration_ms ?? elapsed)}
        </span>
        <ChevronRight className="size-3 shrink-0 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />
      </CollapsibleTrigger>
      {item.summary && <p className="text-muted-foreground px-2.5 pb-1.5 wrap-anywhere">{item.summary}</p>}
      <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
        <div className="flex flex-col gap-1 px-2.5 pb-2">
          <pre className="bg-background max-h-48 overflow-auto rounded-md border p-2 font-mono">
            {JSON.stringify(item.input, null, 2)}
          </pre>
          {item.error && <p className="text-destructive wrap-anywhere">{item.error}</p>}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
