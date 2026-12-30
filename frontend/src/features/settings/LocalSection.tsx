import { HardDrive, Search } from 'lucide-react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomModels } from '@/hooks/useCustomModels';
import { useModels } from '@/hooks/useModels';
import { AddLocalModelForm } from './AddLocalModelForm';
import { CustomModelList } from './CustomModelList';
import { InstalledModelRow } from './InstalledModelRow';
import { SettingsSection } from './SettingsSection';

export function LocalSection() {
  const catalog = useModels();
  const custom = useCustomModels();
  const ollama = catalog.data?.providers.find((item) => item.id === 'ollama');
  const embedding = catalog.data?.embedding_model;
  const added = custom.data?.filter((model) => model.provider === 'ollama');
  // Ollama reports an untagged name back as name:latest.
  const addedIds = new Set(added?.flatMap((model) => [model.model_id, `${model.model_id}:latest`]));
  const others = ollama?.models.filter((model) => !model.custom && !addedIds.has(model.id)) ?? [];

  return (
    <SettingsSection
      id="local"
      title="Local models (Ollama)"
      description="Run on this machine. Private, free and available offline."
      icon={HardDrive}
      status={ollama && (ollama.available ? 'Running' : 'Not reachable')}
    >
      <ErrorBanner error={catalog.error ?? custom.error} />
      {ollama?.error && <p className="text-destructive">{ollama.error}</p>}
      <AddLocalModelForm />
      {(catalog.isLoading || custom.isLoading) && (
        <Skeleton className="h-14" role="status" aria-label="Loading local models" />
      )}
      {added && added.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Your models</h3>
          <CustomModelList label="Added local models" models={added} />
        </div>
      )}
      {others.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Also installed</h3>
          <p className="text-muted-foreground text-xs">Already usable in chat. Give one a friendlier name if you like.</p>
          <ul aria-label="Installed local models">
            {others.map((model) => (
              <InstalledModelRow key={model.id} model={model} />
            ))}
          </ul>
        </div>
      )}
      {embedding && (
        <p className="text-muted-foreground flex flex-wrap items-center gap-2 border-t pt-4 text-xs">
          <Search className="size-3.5" aria-hidden="true" />
          <code className="font-mono">{embedding}</code>
          used for search (embeddings). Changing it needs re-indexing, so it is set on the server.
        </p>
      )}
    </SettingsSection>
  );
}
