import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { NEW_CHAT, startTurn, stopTurn, useTurn } from '../features/chat/stream/turnStore';
import type { ChatRequest } from '../types/api';

export function useChat(conversationId: string | undefined) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const key = conversationId ?? NEW_CHAT;
  const turn = useTurn(key);

  return {
    turn,
    isStreaming: turn?.status === 'streaming',
    send: (request: ChatRequest) =>
      startTurn(request, {
        client,
        redirect: (from, to) => window.location.pathname === from && navigate(to),
      }),
    stop: () => stopTurn(key),
  };
}
