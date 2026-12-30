import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { deleteConversation } from '../api/conversations';
import { discardTurn } from '../features/chat/stream/turnStore';
import { queryKeys } from './queryKeys';

export function useDeleteConversation() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: deleteConversation,
    onMutate: discardTurn,
    onSuccess: (_, id) => {
      if (window.location.pathname === `/chat/${id}`) navigate('/');
      client.removeQueries({ queryKey: queryKeys.conversation(id) });
      return client.invalidateQueries({ queryKey: queryKeys.conversations });
    },
  });
}
