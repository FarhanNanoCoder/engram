import { PageContainer } from '../components/ui/PageContainer/PageContainer';
import { LocalModelsCard } from '../features/settings/LocalModelsCard';
import { ProviderKeys } from '../features/settings/ProviderKeys';

export function SettingsPage() {
  return (
    <PageContainer title="Settings">
      <ProviderKeys />
      <LocalModelsCard />
    </PageContainer>
  );
}
