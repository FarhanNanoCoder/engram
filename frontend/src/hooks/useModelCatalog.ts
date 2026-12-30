import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { searchModelCatalog } from '../api/customModels';
import { queryKeys } from './queryKeys';

export function useModelCatalog(q: string) {
  return useQuery({
    queryKey: [...queryKeys.modelCatalog, q],
    queryFn: () => searchModelCatalog(q),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}
