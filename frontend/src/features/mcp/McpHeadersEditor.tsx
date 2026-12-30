import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { HeaderRow } from './serverValidation';

interface Props {
  rows: HeaderRow[];
  onChange: (rows: HeaderRow[]) => void;
}

export function McpHeadersEditor({ rows, onChange }: Props) {
  const edit = (id: string, patch: Partial<HeaderRow>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  return (
    <div className="flex flex-col gap-2" role="group" aria-label="Headers">
      <span className="text-muted-foreground text-xs font-medium">Headers</span>
      {rows.map((row, position) => (
        <div key={row.id} className="flex gap-2">
          <Input
            aria-label={`Header ${position + 1} name`}
            placeholder="Authorization"
            value={row.key}
            onChange={(event) => edit(row.id, { key: event.target.value })}
          />
          <Input
            aria-label={`Header ${position + 1} value`}
            placeholder="Bearer …"
            type="password"
            autoComplete="new-password"
            value={row.value}
            onChange={(event) => edit(row.id, { value: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove header ${position + 1}`}
            onClick={() => onChange(rows.filter((other) => other.id !== row.id))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => onChange([...rows, { id: crypto.randomUUID(), key: '', value: '' }])}
      >
        <Plus />
        Add header
      </Button>
    </div>
  );
}
