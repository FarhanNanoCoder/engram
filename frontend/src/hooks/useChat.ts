import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { startTurn, stopTurn, turnKey, useRetryingId, useTurn } from '../features/chat/stream/turnStore';
import type { ChatRequest } from '../types/api';

export function useChat(conversationId: string | undefined) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const turn = useTurn(turnKey(conversationId));
  const retryingId = useRetryingId(conversationId);

  return {
    turn,
    retryingId,
    isStreaming: turn?.status === 'streaming' || retryingId !== undefined,
    send: (request: ChatRequest) =>
      startTurn(request, {
        client,
        redirect: (from, to) => window.location.pathname === from && navigate(to),
      }),
    stop: () => stopTurn(turnKey(conversationId, retryingId)),
  };
}
