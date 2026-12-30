import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { sendMessage } from '../api/chat';
import { getConversation } from '../api/conversations';
import type { ChatRequest } from '../types/api';
import { queryKeys } from './queryKeys';

const MUTATION_KEY = ['chat'];

export function useChat(conversationId: string | undefined) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { mutate } = useMutation({
    mutationKey: MUTATION_KEY,
    mutationFn: sendMessage,
    // Pending and failed sends must outlive the view that started them.
    gcTime: Infinity,
    onSuccess: async ({ conversation_id }, request) => {
      void client.invalidateQueries({ queryKey: queryKeys.conversations });
      const queryKey = queryKeys.conversation(conversation_id);
      await client.cancelQueries({ queryKey });
      await client.prefetchQuery({ queryKey, queryFn: () => getConversation(conversation_id) });
      // Only follow a new conversation if the user is still waiting on the new-chat screen.
      if (!request.conversation_id && window.location.pathname === '/') navigate(`/chat/${conversation_id}`);
    },
  });
  const sends = useMutationState({
    filters: { mutationKey: MUTATION_KEY },
    select: (mutation) => mutation.state,
  });
  const latest = sends
    .filter((send) => (send.variables as ChatRequest).conversation_id === conversationId)
    .at(-1);

  return {
    send: mutate,
    request: latest?.status === 'success' ? undefined : (latest?.variables as ChatRequest | undefined),
    isPending: latest?.status === 'pending',
    error: latest?.error ?? null,
  };
}
