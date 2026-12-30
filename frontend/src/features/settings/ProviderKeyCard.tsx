import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Input } from '../../components/ui/Field/Input';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { useDeleteProviderKey } from '../../hooks/useDeleteProviderKey';
import { useSaveProviderKey } from '../../hooks/useSaveProviderKey';
import { formatDate } from '../../lib/format';
import type { ProviderCredentialOut } from '../../types/api';
import styles from './ProviderKeyCard.module.css';

function statusLabel({ configured, source }: ProviderCredentialOut) {
  if (!configured) return 'Not configured';
  return source === 'env' ? 'Configured (env)' : 'Configured (saved)';
}

export function ProviderKeyCard({ credential }: { credential: ProviderCredentialOut }) {
  const { provider, source, api_key_preview, updated_at } = credential;
  const name = provider === 'openrouter' ? 'OpenRouter' : provider;
  const [apiKey, setApiKey] = useState('');
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState('');
  const save = useSaveProviderKey();
  const remove = useDeleteProviderKey();
  const pending = save.isPending || remove.isPending;
  const tooShort = apiKey.trim().length < 8;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || tooShort) return;
    setNotice('');
    remove.reset();
    save.mutate(
      { provider, apiKey: apiKey.trim() },
      {
        onSuccess: () => {
          setApiKey('');
          setVisible(false);
          setNotice('Key saved.');
          save.reset();
        },
      },
    );
  }

  function confirmRemove() {
    if (!window.confirm(`Remove the saved ${name} API key?`)) return;
    setNotice('');
    save.reset();
    remove.mutate(provider, { onSuccess: () => setNotice('Key removed.') });
  }

  return (
    <Card>
      <div className={styles.header}>
        <h2 className={styles.title}>{name}</h2>
        <StatusBadge status={statusLabel(credential)} />
      </div>
      <div className="stack">
        {api_key_preview && (
          <div className="muted">
            Key <code>{api_key_preview}</code>
            {updated_at && `, updated ${formatDate(updated_at)}`}
          </div>
        )}
        {source === 'env' && (
          <div className="muted">
            Set via <code>OPENROUTER_API_KEY</code> on the server. A key saved here takes precedence.
          </div>
        )}
        <form className="stack" onSubmit={submit}>
          <Input
            label={`${name} API key`}
            type={visible ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
          <div className="row">
            <Button type="submit" variant="primary" disabled={pending || tooShort}>
              {save.isPending ? 'Saving' : 'Save'}
            </Button>
            <Button aria-pressed={visible} onClick={() => setVisible(!visible)}>
              {visible ? 'Hide key' : 'Show key'}
            </Button>
            {source === 'database' && (
              <Button variant="danger" disabled={pending} onClick={confirmRemove}>
                {remove.isPending ? 'Removing' : 'Remove'}
              </Button>
            )}
          </div>
        </form>
        <ErrorBanner error={save.error ?? remove.error} />
        {notice && (
          <div className={styles.success} role="status">
            {notice}
          </div>
        )}
        <div className="muted">
          Create a key at{' '}
          <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">
            openrouter.ai/keys
          </a>
          . It is encrypted at rest and never shown again.
        </div>
      </div>
    </Card>
  );
}
