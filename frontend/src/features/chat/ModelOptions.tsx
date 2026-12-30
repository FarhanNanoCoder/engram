import { Badge } from '@/components/ui/badge';
import { SelectGroup, SelectItem, SelectLabel } from '@/components/ui/select';
import type { ModelInfo, ModelProvider } from '@/types/api';

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

export function ModelOptions({ provider }: { provider: ModelProvider }) {
  const free = provider.models.filter((model) => model.free);
  const paid = provider.models.filter((model) => !model.free);
  const render = (model: ModelInfo) => (
    <SelectItem key={model.id} value={model.id}>
      {model.name}
      {provider.id === 'openrouter' && model.free && (
        <Badge variant="secondary" className="bg-success/15 text-success">
          free
        </Badge>
      )}
      {model.context_length && (
        <span className="text-muted-foreground text-xs">{compact.format(model.context_length)} ctx</span>
      )}
    </SelectItem>
  );
  if (!free.length || !paid.length) return provider.models.map(render);
  return (
    <>
      <SelectGroup>
        <SelectLabel>Free</SelectLabel>
        {free.map(render)}
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Paid</SelectLabel>
        {paid.map(render)}
      </SelectGroup>
    </>
  );
}
