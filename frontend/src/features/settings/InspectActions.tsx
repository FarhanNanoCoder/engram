import { Download, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { LabeledInput } from '@/components/LabeledInput';
import { Button } from '@/components/ui/button';
import { useCreateCustomModel } from '@/hooks/useCreateCustomModel';
import type { OllamaModelInfo } from '@/types/api';

interface Props {
  modelId: string;
  info: OllamaModelInfo;
  onAdded: () => void;
}

export function InspectActions({ modelId, info, onAdded }: Props) {
  const [displayName, setDisplayName] = useState('');
  const [confirming, setConfirming] = useState(false);
  const create = useCreateCustomModel();
  const download = !info.installed;

  function add() {
    create.mutate(
      { provider: 'ollama', model_id: modelId, display_name: displayName.trim() || null, download },
      { onSuccess: onAdded },
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    if (download && info.fit === 'too_large') setConfirming(true);
    else add();
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      {download && info.fit === 'tight' && (
        <p className="text-warning text-xs">You can download it, but expect slow answers while other apps are open.</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <LabeledInput
          label="Display name (optional)"
          className="min-w-48 flex-1"
          autoComplete="off"
          maxLength={200}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <Button type="submit" disabled={create.isPending}>
          {download ? <Download /> : <Plus />}
          {download ? 'Download & add' : 'Add'}
        </Button>
      </div>
      {create.error && (
        <p role="alert" className="text-destructive">
          {create.error.message}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Download ${modelId} anyway?`}
        description={`${info.fit_reason} It will probably fail to load or make this computer very slow.`}
        confirmLabel="Download anyway"
        onConfirm={add}
      />
    </form>
  );
}
