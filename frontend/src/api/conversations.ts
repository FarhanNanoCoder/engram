import type { ConversationDetail, ConversationOut } from '../types/api';
import { request } from './client';

export const listConversations = () => request<ConversationOut[]>('/conversations');

export const getConversation = (id: string) => request<ConversationDetail>(`/conversations/${id}`);

export const deleteConversation = (id: string) =>
  request<void>(`/conversations/${id}`, { method: 'DELETE' });
