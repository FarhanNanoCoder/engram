import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './queryKeys';

export function useInvalidateCustomModels() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.customModels }),
      client.invalidateQueries({ queryKey: queryKeys.models }),
      client.invalidateQueries({ queryKey: queryKeys.modelCatalog }),
    ]);
}
