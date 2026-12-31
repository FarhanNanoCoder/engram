import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { ThreadMemoryUpdate } from '@/types/api';
import { MEMORY_LISTS, MemorySection } from './MemorySection';

interface ListProps {
  item: string;
  values: string[];
  onChange: (index: number, value: string) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
}

function EditableList({ item, values, onChange, onRemove, onAdd }: ListProps) {
  return (
    <>
      {values.map((value, index) => (
        <div key={index} className="flex items-start gap-1">
          <Textarea
            className="min-h-9"
            rows={1}
            aria-label={`${item} ${index + 1}`}
            value={value}
            onChange={(event) => onChange(index, event.target.value)}
          />
          <Button variant="ghost" size="icon" aria-label={`Remove ${item} ${index + 1}`} onClick={() => onRemove(index)}>
            <X />
          </Button>
        </div>
      ))}
      <Button variant="ghost" size="sm" className="text-link self-start" onClick={onAdd}>
        <Plus />
        Add {item}
      </Button>
    </>
  );
}

const without = <T,>(items: T[], index: number) => items.filter((_, position) => position !== index);
const replaced = <T,>(items: T[], index: number, item: T) =>
  items.map((old, position) => (position === index ? item : old));

export function MemoryEditor({ draft, onChange }: { draft: ThreadMemoryUpdate; onChange: (d: ThreadMemoryUpdate) => void }) {
  const { facts } = draft;
  return (
    <>
      <MemorySection title="Summary" color="var(--ctx-memory)">
        <Textarea
          aria-label="Summary"
          value={draft.summary}
          onChange={(event) => onChange({ ...draft, summary: event.target.value })}
        />
      </MemorySection>
      <MemorySection title="Facts" color="var(--ctx-history)">
        <EditableList
          item="fact"
          values={facts.map((fact) => fact.text)}
          onChange={(index, text) => onChange({ ...draft, facts: replaced(facts, index, { ...facts[index], text }) })}
          onRemove={(index) => onChange({ ...draft, facts: without(facts, index) })}
          onAdd={() => onChange({ ...draft, facts: [...facts, { text: '', source_message_id: null }] })}
        />
      </MemorySection>
      {MEMORY_LISTS.map(({ key, title, item, color }) => (
        <MemorySection key={key} title={title} color={color}>
          <EditableList
            item={item}
            values={draft[key]}
            onChange={(index, value) => onChange({ ...draft, [key]: replaced(draft[key], index, value) })}
            onRemove={(index) => onChange({ ...draft, [key]: without(draft[key], index) })}
            onAdd={() => onChange({ ...draft, [key]: [...draft[key], ''] })}
          />
        </MemorySection>
      ))}
    </>
  );
}
