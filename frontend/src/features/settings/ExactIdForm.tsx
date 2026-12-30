import { useState, type FormEvent } from 'react';
import { LabeledInput } from '@/components/LabeledInput';
import { Button } from '@/components/ui/button';
import { useCreateCustomModel } from '@/hooks/useCreateCustomModel';
import { suggestedIds } from './modelSuggestions';

const MODEL_ID = /^[\w.-]+\/[\w.-]+(:[\w.-]+)?$/;

export function ExactIdForm() {
  const [modelId, setModelId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const create = useCreateCustomModel();
  const error = invalid ? 'Use vendor/model or vendor/model:tag' : create.error?.message;
  const suggestions = create.error ? suggestedIds(create.error.message) : [];

  function changeId(next: string) {
    setModelId(next);
    setInvalid(false);
    create.reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const id = modelId.trim();
    if (create.isPending || !id) return;
    if (id.length > 200 || !MODEL_ID.test(id)) {
      setInvalid(true);
      return;
    }
    create.mutate(
      { provider: 'openrouter', model_id: id, display_name: displayName.trim() || null },
      {
        onSuccess: () => {
          changeId('');
          setDisplayName('');
        },
      },
    );
  }

  return (
    <form className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-4" onSubmit={submit}>
      <div className="flex flex-wrap items-end gap-2">
        <LabeledInput
          label="OpenRouter model id"
          className="min-w-56 flex-[2] [&_input]:font-mono"
          placeholder="vendor/model:tag"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          aria-invalid={!!error}
          value={modelId}
          onChange={(event) => changeId(event.target.value)}
        />
        <LabeledInput
          label="Display name (optional)"
          className="min-w-40 flex-1"
          autoComplete="off"
          maxLength={200}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <Button type="submit" disabled={create.isPending || !modelId.trim()}>
          {create.isPending ? 'Adding' : 'Add'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive wrap-anywhere">
          {error}
        </p>
      )}
      {suggestions.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Suggested model ids">
          {suggestions.map((id) => (
            <li key={id}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-auto max-w-full rounded-full py-1 font-mono text-xs whitespace-normal"
                onClick={() => changeId(id)}
              >
                {id}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
