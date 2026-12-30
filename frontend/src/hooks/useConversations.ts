import { useQuery } from '@tanstack/react-query';
import { listConversations } from '../api/conversations';
import { queryKeys } from './queryKeys';

export function useConversations() {
  return useQuery({ queryKey: queryKeys.conversations, queryFn: listConversations });
}
