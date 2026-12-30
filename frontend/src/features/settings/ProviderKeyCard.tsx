import { Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { LabeledInput } from '@/components/LabeledInput';
import { StatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useDeleteProviderKey } from '@/hooks/useDeleteProviderKey';
import { useSaveProviderKey } from '@/hooks/useSaveProviderKey';
import { formatDate } from '@/lib/format';
import type { ProviderCredentialOut } from '@/types/api';

function statusLabel({ configured, source }: ProviderCredentialOut) {
  if (!configured) return 'Not configured';
  return source === 'env' ? 'Configured (env)' : 'Configured (saved)';
}

const onError = (error: Error) => toast.error(error.message);

export function ProviderKeyCard({ credential }: { credential: ProviderCredentialOut }) {
  const { provider, source, api_key_preview, updated_at } = credential;
  const name = provider === 'openrouter' ? 'OpenRouter' : provider;
  const [apiKey, setApiKey] = useState('');
  const [visible, setVisible] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const save = useSaveProviderKey();
  const remove = useDeleteProviderKey();
  const pending = save.isPending || remove.isPending;
  const tooShort = apiKey.trim().length < 8;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || tooShort) return;
    save.mutate(
      { provider, apiKey: apiKey.trim() },
      {
        onSuccess: () => {
          setApiKey('');
          setVisible(false);
          toast.success('Key saved.');
          save.reset();
        },
        onError,
      },
    );
  }

  return (
    <Card id={`${provider}-key`} className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <span className="bg-primary/10 text-link flex size-10 items-center justify-center rounded-lg uppercase" aria-hidden="true">
            {name.charAt(0)}
          </span>
          <h2>{name}</h2>
        </CardTitle>
        <CardAction className="flex items-center gap-2">
          <StatusBadge status={statusLabel(credential)} />
          {source === 'database' && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-destructive"
              aria-label={`Remove ${name} API key`}
              disabled={pending}
              onClick={() => setConfirming(true)}
            >
              <Trash2 />
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {api_key_preview && (
          <div className="text-muted-foreground flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono">
              <KeyRound />
              {api_key_preview}
            </Badge>
            {updated_at && `updated ${formatDate(updated_at)}`}
          </div>
        )}
        {source === 'env' && (
          <div className="text-muted-foreground">
            Set via <code className="font-mono">OPENROUTER_API_KEY</code> on the server. A key saved here takes
            precedence.
          </div>
        )}
        <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
          <LabeledInput
            label={`${name} API key`}
            className="min-w-64 flex-1"
            type={visible ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
          <Button
            variant="outline"
            size="icon"
            type="button"
            aria-label={visible ? 'Hide key' : 'Show key'}
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </Button>
          <Button type="submit" disabled={pending || tooShort}>
            {save.isPending ? 'Saving' : 'Save'}
          </Button>
        </form>
        <div className="text-muted-foreground">
          Create a key at{' '}
          <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-link underline underline-offset-4">
            openrouter.ai/keys
          </a>
          . It is encrypted at rest and never shown again.
        </div>
      </CardContent>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove the saved ${name} API key?`}
        description="Models from this provider may become unavailable."
        confirmLabel="Remove"
        onConfirm={() => {
          save.reset();
          remove.mutate(provider, { onSuccess: () => toast.success('Key removed.'), onError });
        }}
      />
    </Card>
  );
}
