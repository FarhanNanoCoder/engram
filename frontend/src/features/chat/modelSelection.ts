import type { ModelsResponse, ProviderId } from '../../types/api';

export interface SavedSelection {
  provider?: ProviderId;
  models?: Partial<Record<ProviderId, string>>;
}

export function resolveSelection(catalog: ModelsResponse, saved: SavedSelection) {
  // An unavailable saved provider is kept, so a local choice never silently falls back to a cloud one.
  const provider =
    catalog.providers.find((item) => item.id === saved.provider) ??
    catalog.providers.find((item) => item.id === catalog.default_provider);
  if (!provider) return undefined;
  const has = (id?: string) => provider.models.some((model) => model.id === id);
  const savedModel = saved.models?.[provider.id];
  let model = provider.models[0]?.id;
  if (has(savedModel)) model = savedModel!;
  else if (has(provider.default_model)) model = provider.default_model;
  return { provider, model };
}
