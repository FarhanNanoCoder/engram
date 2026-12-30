import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { useDeleteProviderKey } from '@/hooks/useDeleteProviderKey';
import { formatDate } from '@/lib/format';
import type { ProviderCredentialOut } from '@/types/api';
import { ApiKeyForm } from './ApiKeyForm';

export function ApiKeyRow({ credential }: { credential: ProviderCredentialOut }) {
  const { source, api_key_preview, updated_at } = credential;
  const [replacing, setReplacing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteProviderKey();
  const saved = source === 'database';

  return (
    <div className="bg-muted/40 flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <KeyRound className="text-muted-foreground size-4" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">API key</span>
          {api_key_preview && <code className="font-mono text-xs">{api_key_preview}</code>}
          <span className="text-muted-foreground text-xs">
            {saved ? 'saved in Engram' : 'set in backend/.env'}
            {updated_at && ` · updated ${formatDate(updated_at)}`}
          </span>
        </div>
        {saved ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" aria-expanded={replacing} onClick={() => setReplacing(!replacing)}>
              Replace
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              disabled={remove.isPending}
              onClick={() => setConfirming(true)}
            >
              Remove
            </Button>
          </div>
        ) : (
          <span className="text-muted-foreground text-xs">Managed by the server (backend/.env)</span>
        )}
      </div>
      {saved && replacing && <ApiKeyForm onSaved={() => setReplacing(false)} onCancel={() => setReplacing(false)} />}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Remove the saved OpenRouter key?"
        description="OpenRouter models stop working until a key is added again."
        confirmLabel="Remove"
        onConfirm={() =>
          remove.mutate('openrouter', {
            onSuccess: () => toast.success('Key removed.'),
            onError: (error) => toast.error(error.message),
          })
        }
      />
    </div>
  );
}
