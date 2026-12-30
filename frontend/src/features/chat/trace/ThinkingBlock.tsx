import { Brain, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useElapsed } from '@/hooks/useElapsed';
import { cn } from '@/lib/utils';
import type { TraceItem } from '@/types/api';

type Thinking = Extract<TraceItem, { type: 'thinking' }>;

export function ThinkingBlock({ item }: { item: Thinking }) {
  const live = item.duration_ms === null;
  const [toggled, setToggled] = useState<boolean>();
  const elapsed = useElapsed(live ? item.startedAt : undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const open = toggled ?? live;
  const seconds = Math.round((item.duration_ms ?? elapsed) / 1000);

  useEffect(() => {
    const box = scroller.current;
    if (live && box && follow.current) box.scrollTop = box.scrollHeight;
  }, [item.text, live, open]);

  return (
    <Collapsible open={open} onOpenChange={setToggled}>
      <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground focus-visible:ring-ring flex items-center gap-1.5 rounded text-xs outline-none focus-visible:ring-2">
        <Brain className={cn('size-3.5', live && 'text-link')} aria-hidden="true" />
        {live ? (
          <>
            <span className="shimmer font-medium">Thinking…</span>
            <span className="tabular-nums">{seconds}s</span>
          </>
        ) : (
          <span>{item.duration_ms ? `Thought for ${Math.max(1, seconds)}s` : 'Thoughts'}</span>
        )}
        <ChevronRight className="size-3 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
        <div
          ref={scroller}
          className="border-primary/40 text-muted-foreground mt-1.5 max-h-48 overflow-y-auto border-l-2 pl-3 space-y-1.5 text-sm leading-normal wrap-anywhere whitespace-pre-wrap"
          onScroll={({ currentTarget: box }) => {
            follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 24;
          }}
          tabIndex={0}
          aria-live="off"
        >
          {item.text
            .trim()
            .split(/\n\s*\n/)
            .map((paragraph, position) => (
              <p key={position}>{paragraph}</p>
            ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
