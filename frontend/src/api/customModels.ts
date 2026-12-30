import type { CatalogModelOut, CustomModelOut, OllamaModelInfo, ProviderId } from '../types/api';
import { postJson, request } from './client';

export const listCustomModels = () => request<CustomModelOut[]>('/settings/models');

export const searchModelCatalog = (q: string) =>
  request<CatalogModelOut[]>(`/settings/models/catalog?${new URLSearchParams({ q, limit: '30' })}`);

export const inspectOllamaModel = (name: string) =>
  request<OllamaModelInfo>(`/settings/models/ollama/inspect?${new URLSearchParams({ name })}`);

export const createCustomModel = (body: {
  provider: ProviderId;
  model_id: string;
  display_name: string | null;
  download?: boolean;
}) => postJson<CustomModelOut>('/settings/models', body);

export const retryModelPull = (id: string) => postJson<CustomModelOut>(`/settings/models/${id}/pull`);

export const updateCustomModel = ({ id, display_name }: { id: string; display_name: string | null }) =>
  request<CustomModelOut>(`/settings/models/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ display_name }),
  });

export const deleteCustomModel = (id: string) => request<void>(`/settings/models/${id}`, { method: 'DELETE' });
