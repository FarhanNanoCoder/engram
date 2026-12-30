import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCreateCustomModel } from '@/hooks/useCreateCustomModel';
import { formatContext } from '@/lib/format';
import type { ModelInfo } from '@/types/api';

export function InstalledModelRow({ model }: { model: ModelInfo }) {
  const [draft, setDraft] = useState<string | null>(null);
  const create = useCreateCustomModel();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending || !draft?.trim()) return;
    create.mutate(
      { provider: 'ollama', model_id: model.id, display_name: draft.trim() },
      { onError: (error) => toast.error(error.message) },
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-2 border-b py-2.5 last:border-b-0">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
        <code className="font-mono text-xs wrap-anywhere">{model.name}</code>
        {model.context_length && (
          <span className="text-muted-foreground text-xs">{formatContext(model.context_length)}</span>
        )}
      </div>
      {draft === null ? (
        <Button variant="ghost" size="sm" aria-label={`Add display name for ${model.name}`} onClick={() => setDraft('')}>
          Add display name
        </Button>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDraft(null);
          }}
        >
          <Input
            autoFocus
            aria-label={`Display name for ${model.name}`}
            className="h-8 w-48"
            maxLength={200}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={create.isPending || !draft.trim()}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </form>
      )}
    </li>
  );
}
