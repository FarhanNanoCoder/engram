import { ModelBadges } from '@/components/ModelBadges';
import { Badge } from '@/components/ui/badge';
import { SelectGroup, SelectItem, SelectLabel } from '@/components/ui/select';
import type { ModelInfo, ModelProvider } from '@/types/api';

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

export function ModelOptions({ provider }: { provider: ModelProvider }) {
  const custom = provider.models.filter((model) => model.custom);
  const catalog = provider.models.filter((model) => !model.custom);
  const free = catalog.filter((model) => model.free);
  const paid = catalog.filter((model) => !model.free);
  const render = (model: ModelInfo) => (
    <SelectItem key={model.id} value={model.id}>
      {model.display_name ?? model.name}
      {model.custom ? (
        <ModelBadges model={model} />
      ) : (
        provider.id === 'openrouter' &&
        model.free && (
          <Badge variant="secondary" className="bg-success/15 text-success">
            Free
          </Badge>
        )
      )}
      {model.context_length && (
        <span className="text-muted-foreground text-xs">{compact.format(model.context_length)} ctx</span>
      )}
    </SelectItem>
  );
  const group = (label: string, models: ModelInfo[]) =>
    models.length > 0 && (
      <SelectGroup>
        <SelectLabel>{label}</SelectLabel>
        {models.map(render)}
      </SelectGroup>
    );
  const split = free.length > 0 && paid.length > 0;
  if (!custom.length && !split) return catalog.map(render);
  return (
    <>
      {group('Your models', custom)}
      {split ? (
        <>
          {group('Free', free)}
          {group('Paid', paid)}
        </>
      ) : (
        group('Catalog', catalog)
      )}
    </>
  );
}
