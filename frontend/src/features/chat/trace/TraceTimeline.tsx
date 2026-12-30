import { ChevronRight, ListTree } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { TraceItem } from '@/types/api';
import { ThinkingBlock } from './ThinkingBlock';
import { ToolStep } from './ToolStep';
import { traceSummary } from './traceSummary';

export function TraceTimeline({ trace, live }: { trace: TraceItem[]; live: boolean }) {
  // A manual toggle holds only for the phase (streaming or finished) it was made in.
  const [toggled, setToggled] = useState<{ live: boolean; open: boolean }>();
  const open = toggled?.live === live ? toggled.open : live;
  if (!trace.length) return null;
  return (
    <Collapsible open={open} onOpenChange={(next) => setToggled({ live, open: next })}>
      <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground focus-visible:ring-ring flex items-center gap-1.5 rounded text-sm font-medium outline-none focus-visible:ring-2">
        <ListTree className={cn('size-4', live && 'text-link')} aria-hidden="true" />
        <span className={cn(live && 'shimmer')}>{live ? 'Working…' : traceSummary(trace)}</span>
        <ChevronRight className="size-3.5 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
        <ol className="flex flex-col gap-2 pt-2" aria-label="Agent steps">
          {trace.map((item, position) => (
            <motion.li key={position} initial={live ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }}>
              {item.type === 'thinking' ? <ThinkingBlock item={item} /> : <ToolStep item={item} />}
            </motion.li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}
