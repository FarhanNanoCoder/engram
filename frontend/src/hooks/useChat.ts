import { useMutation, useQueryClient } from '@tanstack/react-query';
import { sendMessage } from '../api/chat';
import { getConversation } from '../api/conversations';
import { queryKeys } from './queryKeys';

export function useChat() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendMessage,
    onSuccess: ({ conversation_id }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.conversations }),
        client.prefetchQuery({
          queryKey: queryKeys.conversation(conversation_id),
          queryFn: () => getConversation(conversation_id),
        }),
      ]),
  });
}
