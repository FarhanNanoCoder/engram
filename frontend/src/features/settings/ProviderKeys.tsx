import { Button } from '../../components/ui/Button/Button';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import { useProviderCredentials } from '../../hooks/useProviderCredentials';
import { ProviderKeyCard } from './ProviderKeyCard';

export function ProviderKeys() {
  const { data, error, isLoading, refetch } = useProviderCredentials();
  if (isLoading) return <Spinner label="Loading settings" />;
  return (
    <>
      <ErrorBanner error={error}>
        <Button onClick={() => refetch()}>Retry</Button>
      </ErrorBanner>
      {data?.map((credential) => (
        <ProviderKeyCard key={credential.provider} credential={credential} />
      ))}
    </>
  );
}
