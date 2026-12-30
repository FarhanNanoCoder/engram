import type { CustomModelOut } from '../types/api';
import { postJson, request } from './client';

export const listCustomModels = () => request<CustomModelOut[]>('/settings/models');

export const createCustomModel = (body: { model_id: string; display_name: string | null }) =>
  postJson<CustomModelOut>('/settings/models', { provider: 'openrouter', ...body });

export const updateCustomModel = ({ id, display_name }: { id: string; display_name: string | null }) =>
  request<CustomModelOut>(`/settings/models/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ display_name }),
  });

export const deleteCustomModel = (id: string) => request<void>(`/settings/models/${id}`, { method: 'DELETE' });
