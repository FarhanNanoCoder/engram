import { PageContainer } from '@/components/PageContainer';
import { BackgroundModelsCard } from '@/features/settings/BackgroundModelsCard';
import { LocalSection } from '@/features/settings/LocalSection';
import { OpenRouterSection } from '@/features/settings/OpenRouterSection';

export function SettingsPage() {
  return (
    <PageContainer
      title="Settings"
      description="Choose where answers come from: models running on this machine, or hosted ones through OpenRouter."
    >
      <div className="flex max-w-4xl flex-col gap-6">
        <LocalSection />
        <OpenRouterSection />
        <BackgroundModelsCard />
      </div>
    </PageContainer>
  );
}
