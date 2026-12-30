import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './queryKeys';

export function useInvalidateMcpServers() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.mcpServers });
}
