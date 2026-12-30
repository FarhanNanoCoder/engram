import { ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { LabeledInput } from '@/components/LabeledInput';
import { ModelBadges } from '@/components/ModelBadges';
import { Button } from '@/components/ui/button';
import { useCreateCustomModel } from '@/hooks/useCreateCustomModel';
import type { CatalogModelOut } from '@/types/api';

interface Props {
  model: CatalogModelOut;
  onBack: () => void;
  onAdded: () => void;
}

export function CatalogSelection({ model, onBack, onAdded }: Props) {
  const [displayName, setDisplayName] = useState('');
  const create = useCreateCustomModel();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    create.mutate(
      { provider: 'openrouter', model_id: model.id, display_name: displayName.trim() || null },
      { onSuccess: onAdded },
    );
  }

  return (
    <form className="flex flex-col gap-3 p-4" onSubmit={submit}>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{model.name}</p>
          <ModelBadges model={model} />
        </div>
        <code className="text-muted-foreground font-mono text-xs wrap-anywhere">{model.id}</code>
        {model.description && <p className="text-muted-foreground text-xs">{model.description}</p>}
      </div>
      <LabeledInput
        label="Display name (optional)"
        autoFocus
        autoComplete="off"
        maxLength={200}
        placeholder={model.name}
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
      />
      {create.error && (
        <p role="alert" className="text-destructive">
          {create.error.message}
        </p>
      )}
      <div className="flex justify-between gap-2">
        <Button variant="ghost" type="button" onClick={onBack}>
          <ArrowLeft />
          Back
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Adding' : 'Add'}
        </Button>
      </div>
    </form>
  );
}
