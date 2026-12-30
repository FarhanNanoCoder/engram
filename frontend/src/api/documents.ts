import type { DocumentOut, GithubRequest, JobOut, UploadResponse } from '../types/api';
import { postJson, request } from './client';

export const listDocuments = () => request<DocumentOut[]>('/documents');

export function uploadDocument(file: File) {
  const body = new FormData();
  body.append('file', file);
  return request<UploadResponse>('/documents', { method: 'POST', body });
}

export const registerRepository = (payload: GithubRequest) =>
  postJson<UploadResponse>('/documents/github', payload);

export const deleteDocument = (id: string) => request<void>(`/documents/${id}`, { method: 'DELETE' });

export const reindexDocument = (id: string) => postJson<JobOut>(`/documents/${id}/reindex`);
