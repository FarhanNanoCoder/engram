import { CornerUpLeft } from 'lucide-react';
import type { ThreadMemory } from '@/types/api';
import { MEMORY_LISTS, MemorySection } from './MemorySection';

const none = <p className="text-muted-foreground">None</p>;

export function MemoryView({ memory, onShowSource }: { memory: ThreadMemory; onShowSource: (id: string) => void }) {
  return (
    <>
      <MemorySection title="Summary" color="var(--ctx-memory)">
        {memory.summary ? <p className="leading-6 whitespace-pre-wrap">{memory.summary}</p> : none}
      </MemorySection>
      <MemorySection title="Facts" color="var(--ctx-history)">
        {memory.facts.length === 0 && none}
        <ul className="flex flex-col gap-2">
          {memory.facts.map((fact, position) => (
            <li key={position} className="bg-muted/40 flex flex-col items-start gap-2 rounded-lg border p-3">
              <span>{fact.text}</span>
              {fact.source_message_id && (
                <button
                  type="button"
                  className="text-link bg-primary/10 hover:bg-primary/20 focus-visible:ring-ring/50 flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium outline-none focus-visible:ring-[3px]"
                  aria-label={`Show the source message of: ${fact.text}`}
                  onClick={() => onShowSource(fact.source_message_id!)}
                >
                  <CornerUpLeft className="size-3" aria-hidden="true" />
                  Source message
                </button>
              )}
            </li>
          ))}
        </ul>
      </MemorySection>
      {MEMORY_LISTS.map(({ key, title, color }) => (
        <MemorySection key={key} title={title} color={color}>
          {memory[key].length === 0 ? (
            none
          ) : (
            <ul className="marker:text-muted-foreground list-disc pl-5 leading-6">
              {memory[key].map((item, position) => (
                <li key={position}>{item}</li>
              ))}
            </ul>
          )}
        </MemorySection>
      ))}
    </>
  );
}
