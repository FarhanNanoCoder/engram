import type { ChatRequest, StreamEvent } from '../types/api';
import { apiFetch } from './client';
import { createSseParser } from './sse';

export async function streamChat(payload: ChatRequest, signal: AbortSignal, onEvent: (event: StreamEvent) => void) {
  const response = await apiFetch('/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(payload),
    signal,
  });
  const push = createSseParser((type, data) => onEvent({ ...JSON.parse(data), type } as StreamEvent));
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    push(decoder.decode(value, { stream: true }));
  }
}
