import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { Source } from '@/types/api';
import { SourceCard } from './SourceCard';

interface Props {
  sources: Source[];
  citation: { index: number } | null;
  onCite: (index: number) => void;
  onClose: () => void;
}

export function SourceList({ sources, citation, onCite, onClose }: Props) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(citation);

  if (citation !== seen) {
    setSeen(citation);
    if (citation) setOpen(true);
  }

  if (!sources.length) return null;

  function toggle(next: boolean) {
    setOpen(next);
    if (!next) onClose();
  }

  return (
    <Collapsible open={open} onOpenChange={toggle}>
      <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground focus-visible:ring-ring flex items-center gap-1.5 rounded text-xs font-medium tracking-wider uppercase outline-none focus-visible:ring-2">
        Sources ({sources.length})
        <ChevronRight className="size-3 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />
      </CollapsibleTrigger>
      {!open && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {sources.map((source) => (
            <li key={source.index} className="max-w-full">
              <button
                type="button"
                className="bg-background/60 hover:bg-accent/60 focus-visible:ring-ring flex max-w-72 gap-1.5 rounded-full border px-2.5 py-0.5 text-xs outline-none focus-visible:ring-2"
                title={`${source.document} ${source.location}`}
                onClick={() => onCite(source.index)}
              >
                <span className="truncate">
                  [{source.index}] {source.document}
                </span>
                <span className="text-muted-foreground min-w-0 truncate font-mono">{source.location}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
        <ul className="flex flex-col gap-2 pt-2">
          {sources.map((source) => (
            <SourceCard
              key={source.index}
              source={source}
              activation={source.index === citation?.index ? citation : null}
            />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
