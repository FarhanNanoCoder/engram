import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { LabeledInput } from '@/components/LabeledInput';
import { Button } from '@/components/ui/button';
import { useSaveProviderKey } from '@/hooks/useSaveProviderKey';

export function ApiKeyForm({ onSaved, onCancel }: { onSaved?: () => void; onCancel?: () => void }) {
  const [apiKey, setApiKey] = useState('');
  const [visible, setVisible] = useState(false);
  const save = useSaveProviderKey();
  const tooShort = apiKey.trim().length < 8;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending || tooShort) return;
    save.mutate(
      { provider: 'openrouter', apiKey: apiKey.trim() },
      {
        onSuccess: () => {
          setApiKey('');
          save.reset();
          toast.success('Key saved.');
          onSaved?.();
        },
      },
    );
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <div className="flex flex-wrap items-end gap-2">
        <LabeledInput
          label="OpenRouter API key"
          className="min-w-56 flex-1"
          type={visible ? 'text' : 'password'}
          autoFocus={!!onCancel}
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
          aria-invalid={!!save.error}
          value={apiKey}
          onChange={(event) => {
            setApiKey(event.target.value);
            if (save.error) save.reset();
          }}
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
        <Button type="submit" disabled={save.isPending || tooShort}>
          {save.isPending ? 'Checking' : 'Save key'}
        </Button>
        {onCancel && (
          <Button variant="ghost" type="button" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {save.error && (
        <p role="alert" className="text-destructive">
          {save.error.message}
        </p>
      )}
      <p className="text-muted-foreground text-xs">
        Create a key at{' '}
        <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-link underline underline-offset-4">
          openrouter.ai/keys
        </a>
        . It is checked, encrypted at rest and never shown again.
      </p>
    </form>
  );
}
