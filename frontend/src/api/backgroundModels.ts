import type { BackgroundModels } from '../types/api';
import { request } from './client';

export const getBackgroundModels = () => request<BackgroundModels>('/settings/background-models');

export const saveBackgroundModels = (body: BackgroundModels) =>
  request<BackgroundModels>('/settings/background-models', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
