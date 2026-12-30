import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatDuration } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ToolExecutionInfo } from '@/types/api';

export function ToolTrace({ executions }: { executions: ToolExecutionInfo[] }) {
  if (!executions.length) return null;
  return (
    <Collapsible>
      <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs">
        <ChevronRight className="size-3 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />
        Tool executions ({executions.length})
      </CollapsibleTrigger>
      <CollapsibleContent className="data-[state=open]:animate-in data-[state=open]:fade-in">
        <ol className="mt-2 flex flex-col gap-2 text-xs">
          {executions.map((execution, position) => (
            <li key={position} className="rounded-lg border p-2">
              <code className="font-mono">{execution.tool}</code>{' '}
              {execution.tool.startsWith('mcp_') && (
                <Badge variant="outline" className="text-link mr-1">
                  MCP
                </Badge>
              )}
              <span className={cn(execution.error ? 'text-destructive' : 'text-success')}>{execution.status}</span>{' '}
              <span className="text-muted-foreground">{formatDuration(execution.duration_ms)}</span>
              <pre className="bg-background mt-1 overflow-auto rounded-md border p-2 font-mono">
                {JSON.stringify(execution.input, null, 2)}
              </pre>
              {execution.error && <p className="text-destructive mt-1">{execution.error}</p>}
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}
