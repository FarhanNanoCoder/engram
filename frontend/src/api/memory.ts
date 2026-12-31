import type { ThreadMemory, ThreadMemoryUpdate } from '../types/api';
import { ApiError, request } from './client';

/** null while the chat has no memory yet. */
export const getThreadMemory = (conversationId: string) =>
  request<ThreadMemory>(`/conversations/${conversationId}/memory`).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });

export const saveThreadMemory = (
  conversationId: string,
  body: ThreadMemoryUpdate & { version: number },
) =>
  request<ThreadMemory>(`/conversations/${conversationId}/memory`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
