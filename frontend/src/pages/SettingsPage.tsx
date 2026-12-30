import { PageContainer } from '@/components/PageContainer';
import { LocalModelsCard } from '@/features/settings/LocalModelsCard';
import { ProviderKeys } from '@/features/settings/ProviderKeys';

export function SettingsPage() {
  return (
    <PageContainer title="Settings" description="Model providers and API keys.">
      <ProviderKeys />
      <LocalModelsCard />
    </PageContainer>
  );
}
