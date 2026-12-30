import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteConversation } from '../api/conversations';
import { queryKeys } from './queryKeys';

export function useDeleteConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteConversation,
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.conversations }),
  });
}
