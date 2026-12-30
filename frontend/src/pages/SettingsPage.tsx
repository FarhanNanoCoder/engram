import { PageContainer } from '@/components/PageContainer';
import { CustomModelsCard } from '@/features/settings/CustomModelsCard';
import { LocalModelsCard } from '@/features/settings/LocalModelsCard';
import { ProviderKeys } from '@/features/settings/ProviderKeys';

export function SettingsPage() {
  return (
    <PageContainer title="Settings" description="Model providers and API keys.">
      <ProviderKeys />
      <CustomModelsCard />
      <LocalModelsCard />
    </PageContainer>
  );
}
