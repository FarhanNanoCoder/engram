import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useProviderCredentials } from '@/hooks/useProviderCredentials';
import { ProviderKeyCard } from './ProviderKeyCard';

export function ProviderKeys() {
  const { data, error, isLoading, refetch } = useProviderCredentials();
  if (isLoading) return <Skeleton className="h-56 rounded-xl" role="status" aria-label="Loading settings" />;
  return (
    <>
      <ErrorBanner error={error}>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Retry
        </Button>
      </ErrorBanner>
      {data?.map((credential) => (
        <ProviderKeyCard key={credential.provider} credential={credential} />
      ))}
    </>
  );
}
