import { Link } from 'react-router-dom';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import type { useModelSelection } from '@/hooks/useModelSelection';
import { useProviderCredentials } from '@/hooks/useProviderCredentials';
import type { ModelProvider, ProviderId } from '@/types/api';
import { ModelOptions } from './ModelOptions';

function emptyHint(provider: ModelProvider) {
  if (!provider.available || provider.models.length) return null;
  if (provider.id !== 'ollama') return `No ${provider.label} models available.`;
  return (
    <>
      No local models — run <code className="font-mono">ollama pull {provider.default_model}</code>
    </>
  );
}

export function ModelPicker({ catalog, current, setProvider, setModel }: ReturnType<typeof useModelSelection>) {
  const credentials = useProviderCredentials();
  if (catalog.isLoading) {
    return <Skeleton className="mx-auto h-8 w-full max-w-3xl" role="status" aria-label="Loading models" />;
  }
  if (!current) {
    return (
      <ErrorBanner error={catalog.error}>
        <Button variant="outline" size="sm" onClick={() => catalog.refetch()}>
          Reload models
        </Button>
      </ErrorBanner>
    );
  }

  const { provider, model } = current;
  const providers = catalog.data!.providers;
  const unavailable = providers.filter((item) => !item.available);
  const hint = emptyHint(provider);
  const needsKey = (id: ProviderId) =>
    credentials.data?.some((item) => item.provider === id && !item.configured);

  return (
    <div className="text-muted-foreground mx-auto flex w-full max-w-3xl flex-col gap-1 text-xs">
      <div className="flex flex-wrap gap-2">
        <Select value={provider.id} onValueChange={(value) => setProvider(value as ProviderId)}>
          <SelectTrigger size="sm" aria-label="Provider" title={provider.error ?? undefined}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {providers.map((item) => (
              <SelectItem key={item.id} value={item.id} disabled={!item.available} title={item.error ?? undefined}>
                {item.available ? item.label : `${item.label} (unavailable)`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={model ?? ''} disabled={!model} onValueChange={setModel}>
          <SelectTrigger size="sm" aria-label="Model" className="max-w-full min-w-0">
            <SelectValue placeholder="No models" />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <ModelOptions provider={provider} />
          </SelectContent>
        </Select>
      </div>
      {unavailable.map((item) => (
        <p key={item.id}>
          {item.label}:{' '}
          {needsKey(item.id) ? (
            <Link to="/settings" className="text-link underline underline-offset-4">
              Add {item.label} key
            </Link>
          ) : (
            (item.error ?? 'unavailable')
          )}
        </p>
      ))}
      {hint && <p>{hint}</p>}
    </div>
  );
}
