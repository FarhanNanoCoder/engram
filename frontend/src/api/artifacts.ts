import type { ArtifactDetail } from '../types/api';
import { request } from './client';

export type ArtifactSummary = Omit<ArtifactDetail, 'content' | 'versions'>;

export const getArtifact = (id: string, version?: number) =>
  request<ArtifactDetail>(`/artifacts/${id}${version === undefined ? '' : `?version=${version}`}`);

export const listArtifacts = (query: string) =>
  request<{ items: ArtifactSummary[]; total: number }>(`/artifacts?${query}`);

export const renameArtifact = ({ id, title }: { id: string; title: string }) =>
  request<unknown>(`/artifacts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });

export const deleteArtifact = (id: string) => request<void>(`/artifacts/${id}`, { method: 'DELETE' });
