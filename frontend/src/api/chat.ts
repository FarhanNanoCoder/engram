import type { ChatRequest, ChatResponse } from '../types/api';
import { postJson } from './client';

export const sendMessage = (payload: ChatRequest) => postJson<ChatResponse>('/chat', payload);
