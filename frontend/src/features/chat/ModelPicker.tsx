import { Link } from 'react-router-dom';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { useModelSelection } from '@/hooks/useModelSelection';
import { useProviderCredentials } from '@/hooks/useProviderCredentials';
import type { ModelProvider, ProviderId } from '@/types/api';
import { ModelList } from './ModelList';
import { PickerSection } from './PickerSection';
import { ProviderToggle } from './ProviderToggle';

function emptyHint(provider: ModelProvider) {
  if (!provider.available || provider.models.length) return null;
  if (provider.id !== 'ollama') return `No ${provider.label} models available.`;
  return (
    <>
      No local models yet —{' '}
      <Link to="/settings" className="text-link underline underline-offset-4">
        add one in Settings
      </Link>
    </>
  );
}

type Props = ReturnType<typeof useModelSelection> & { onModelPicked: () => void };

export function ModelPicker({ catalog, current, setProvider, setModel, onModelPicked }: Props) {
  const credentials = useProviderCredentials();
  if (catalog.isLoading) {
    return <Skeleton className="h-40 shrink-0" role="status" aria-label="Loading models" />;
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
    <>
      <PickerSection title="Provider">
        <ProviderToggle
          name="chat-provider"
          providers={providers}
          value={provider.id}
          disabled={(item) => !item.available}
          onChange={setProvider}
        />
      </PickerSection>
      <PickerSection title="Model">
        {provider.models.length > 0 && (
          <ModelList
            key={provider.id}
            provider={provider}
            value={model}
            onChange={(next) => {
              setModel(next);
              onModelPicked();
            }}
          />
        )}
        {unavailable.map((item) => (
          <p key={item.id} className="text-muted-foreground text-xs wrap-anywhere">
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
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </PickerSection>
    </>
  );
}
