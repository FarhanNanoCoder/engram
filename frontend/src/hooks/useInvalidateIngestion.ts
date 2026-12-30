import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './queryKeys';

export function useInvalidateIngestion() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.documents }),
      client.invalidateQueries({ queryKey: queryKeys.jobs }),
    ]);
}
