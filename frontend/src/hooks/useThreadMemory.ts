import { useQuery } from '@tanstack/react-query';
import { getThreadMemory } from '../api/memory';
import { queryKeys } from './queryKeys';

export function useThreadMemory(conversationId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.memory(conversationId ?? ''),
    queryFn: () => getThreadMemory(conversationId!),
    enabled: Boolean(conversationId),
  });
}
