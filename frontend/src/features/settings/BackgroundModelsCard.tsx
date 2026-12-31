import { Wand2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useBackgroundModels } from '@/hooks/useBackgroundModels';
import { useCustomModels } from '@/hooks/useCustomModels';
import { useModels } from '@/hooks/useModels';
import { useProviderCredentials } from '@/hooks/useProviderCredentials';
import { useSaveBackgroundModels } from '@/hooks/useSaveBackgroundModels';
import { BackgroundModelRow } from './BackgroundModelRow';
import { SettingsSection } from './SettingsSection';

const ROWS = [
  { key: 'title', title: 'Chat titles', description: 'Names a new chat after its first answer.', localDefault: 'qwen3:0.6b' },
  {
    key: 'memory',
    title: 'Thread memory',
    description: 'Summarizes older messages so long chats keep their facts.',
    localDefault: 'qwen3:1.7b',
  },
] as const;

export function BackgroundModelsCard() {
  const settings = useBackgroundModels();
  const catalog = useModels();
  const custom = useCustomModels();
  const credentials = useProviderCredentials();
  const save = useSaveBackgroundModels();
  const hasKey = !!credentials.data?.some((item) => item.provider === 'openrouter' && item.configured);
  const invalid = save.error instanceof ApiError && save.error.status === 422 ? save.error.message : undefined;

  return (
    <SettingsSection
      id="background"
      title="Background models"
      description="Small jobs that run beside your chats."
      icon={Wand2}
    >
      <p className="text-muted-foreground text-xs">
        Small local models are enough: qwen3:0.6b for titles, qwen3:1.7b for memory.
      </p>
      <ErrorBanner error={settings.error}>
        <Button variant="outline" size="sm" onClick={() => settings.refetch()}>
          Retry
        </Button>
      </ErrorBanner>
      {(settings.isLoading || catalog.isLoading) && (
        <Skeleton className="h-40" role="status" aria-label="Loading background models" />
      )}
      {settings.data &&
        catalog.data &&
        ROWS.map(({ key, ...row }) => (
          <BackgroundModelRow
            key={key}
            id={`background-${key}`}
            {...row}
            choice={settings.data[key]}
            providers={catalog.data.providers}
            hasKey={hasKey}
            downloading={!!custom.data?.some((m) => m.model_id === settings.data[key].model && m.status === 'pulling')}
            error={save.variables?.row === key ? invalid : undefined}
            onChange={(choice) => save.mutate({ row: key, next: { ...settings.data, [key]: choice } })}
          />
        ))}
      {credentials.data && !hasKey && (
        <p className="text-muted-foreground text-xs">
          Add your OpenRouter API key above to use OpenRouter for these jobs.
        </p>
      )}
    </SettingsSection>
  );
}
