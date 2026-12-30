import { useQuery } from '@tanstack/react-query';
import { listModels } from '../api/models';
import { queryKeys } from './queryKeys';

export function useModels() {
  return useQuery({
    queryKey: queryKeys.models,
    queryFn: listModels,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}
