import { useQuery } from '@tanstack/react-query';
import { listMcpServers } from '../api/mcp';
import { queryKeys } from './queryKeys';

export function useMcpServers() {
  return useQuery({ queryKey: queryKeys.mcpServers, queryFn: listMcpServers });
}
