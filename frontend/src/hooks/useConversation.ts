import { useQuery } from '@tanstack/react-query';
import { getConversation } from '../api/conversations';
import { queryKeys } from './queryKeys';

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.conversation(id ?? ''),
    queryFn: () => getConversation(id!),
    enabled: Boolean(id),
  });
}
