import { ChevronRight } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useUpdateMcpServer } from '@/hooks/useUpdateMcpServer';
import type { McpServerOut } from '@/types/api';
import { McpToolRow } from './McpToolRow';

export function McpToolList({ server: { id, tools } }: { server: McpServerOut }) {
  const update = useUpdateMcpServer();
  if (!tools.length) return null;

  const disabled = update.isPending
    ? (update.variables.disabled_tools ?? [])
    : tools.filter((tool) => !tool.enabled).map((tool) => tool.name);

  return (
    <Collapsible>
      <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground focus-visible:ring-ring flex items-center gap-1 rounded text-xs outline-none focus-visible:ring-2">
        <ChevronRight className="size-3 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />
        Tools ({tools.length - disabled.length}/{tools.length})
      </CollapsibleTrigger>
      <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
        <ul className="mt-2 flex flex-col divide-y border-t">
          {tools.map((tool) => (
            <McpToolRow
              key={tool.name}
              tool={tool}
              enabled={!disabled.includes(tool.name)}
              pending={update.isPending}
              onToggle={(enabled) =>
                update.mutate({
                  id,
                  disabled_tools: enabled
                    ? disabled.filter((name) => name !== tool.name)
                    : [...disabled, tool.name],
                })
              }
            />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
