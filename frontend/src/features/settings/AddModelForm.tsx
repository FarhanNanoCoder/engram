import { useId, useState, type FormEvent } from 'react';
import { LabeledInput } from '@/components/LabeledInput';
import { Button } from '@/components/ui/button';
import { useCreateCustomModel } from '@/hooks/useCreateCustomModel';

const MODEL_ID = /^[\w.-]+\/[\w.-]+(:[\w.-]+)?$/;
const FORMAT_HINT = 'Use vendor/model or vendor/model:tag';

export function AddModelForm() {
  const [modelId, setModelId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [invalid, setInvalid] = useState(false);
  const create = useCreateCustomModel();
  const errorId = useId();
  const error = invalid ? FORMAT_HINT : create.error?.message;

  function clearError() {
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
      { model_id: id, display_name: displayName.trim() || null },
      {
        onSuccess: () => {
          setModelId('');
          setDisplayName('');
        },
      },
    );
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <div className="flex flex-wrap items-end gap-2">
        <LabeledInput
          label="Model id"
          className="min-w-64 flex-[2] font-mono"
          placeholder="nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          value={modelId}
          onChange={(event) => {
            setModelId(event.target.value);
            clearError();
          }}
        />
        <LabeledInput
          label="Display name (optional)"
          className="min-w-48 flex-1"
          autoComplete="off"
          maxLength={200}
          value={displayName}
          onChange={(event) => {
            setDisplayName(event.target.value);
            clearError();
          }}
        />
        <Button type="submit" disabled={create.isPending || !modelId.trim()}>
          {create.isPending ? 'Adding' : 'Add'}
        </Button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-destructive wrap-anywhere">
          {error}
        </p>
      )}
    </form>
  );
}
