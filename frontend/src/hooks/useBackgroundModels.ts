import { useQuery } from '@tanstack/react-query';
import { getBackgroundModels } from '../api/backgroundModels';
import { queryKeys } from './queryKeys';

export function useBackgroundModels() {
  return useQuery({ queryKey: queryKeys.backgroundModels, queryFn: getBackgroundModels });
}
