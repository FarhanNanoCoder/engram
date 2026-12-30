import { useQuery } from '@tanstack/react-query';
import { getHealth } from '../api/health';
import { queryKeys } from './queryKeys';

export function useHealth() {
  return useQuery({ queryKey: queryKeys.health, queryFn: getHealth, refetchInterval: 15000, retry: false });
}
