import type { ProviderCredentialOut, ProviderId } from '../types/api';
import { request } from './client';

export const listProviderCredentials = () => request<ProviderCredentialOut[]>('/settings/providers');

export const saveProviderKey = ({ provider, apiKey }: { provider: ProviderId; apiKey: string }) =>
  request<ProviderCredentialOut>(`/settings/providers/${provider}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey }),
  });

export const deleteProviderKey = (provider: ProviderId) =>
  request<void>(`/settings/providers/${provider}`, { method: 'DELETE' });
