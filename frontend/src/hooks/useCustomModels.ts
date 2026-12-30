import { useQuery } from '@tanstack/react-query';
import { listCustomModels } from '../api/customModels';
import { queryKeys } from './queryKeys';

export function useCustomModels() {
  return useQuery({ queryKey: queryKeys.customModels, queryFn: listCustomModels });
}
