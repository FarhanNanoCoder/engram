import { Cloud, Lock } from 'lucide-react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useModels } from '@/hooks/useModels';
import { useProviderCredentials } from '@/hooks/useProviderCredentials';
import { ApiKeyForm } from './ApiKeyForm';
import { ApiKeyRow } from './ApiKeyRow';
import { OpenRouterModels } from './OpenRouterModels';
import { SettingsSection } from './SettingsSection';

export function OpenRouterSection() {
  const credentials = useProviderCredentials();
  const credential = credentials.data?.find((item) => item.provider === 'openrouter');
  const provider = useModels().data?.providers.find((item) => item.id === 'openrouter');
  let status: string | undefined;
  if (credential && !credential.configured) status = 'Not set up';
  else if (credential && provider) status = provider.available ? 'Connected' : 'Unreachable';

  return (
    <SettingsSection
      id="openrouter"
      title="OpenRouter"
      description="Hosted models, billed to your own OpenRouter account. One key covers all of them."
      icon={Cloud}
      status={status}
    >
      <ErrorBanner error={credentials.error}>
        <Button variant="outline" size="sm" onClick={() => credentials.refetch()}>
          Retry
        </Button>
      </ErrorBanner>
      {credentials.isLoading && <Skeleton className="h-24" role="status" aria-label="Loading OpenRouter settings" />}
      {status === 'Unreachable' && <p className="text-destructive">{provider?.error}</p>}
      {credential &&
        (credential.configured ? (
          <>
            <ApiKeyRow credential={credential} />
            <OpenRouterModels />
          </>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <h3 className="font-semibold">Step 1 · Add your API key</h3>
              <ApiKeyForm />
            </div>
            <div className="text-muted-foreground bg-muted/40 flex items-center gap-3 rounded-lg border border-dashed p-4">
              <Lock className="size-4 shrink-0" aria-hidden="true" />
              <p>
                <span className="font-semibold">Step 2 · Add models.</span> Unlocks once your key is saved.
              </p>
            </div>
          </>
        ))}
    </SettingsSection>
  );
}
