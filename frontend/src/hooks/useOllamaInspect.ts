import { useQuery } from '@tanstack/react-query';
import { inspectOllamaModel } from '../api/customModels';
import { queryKeys } from './queryKeys';

export function useOllamaInspect(name: string | null) {
  return useQuery({
    queryKey: [...queryKeys.ollamaInspect, name],
    queryFn: () => inspectOllamaModel(name!),
    enabled: !!name,
    retry: false,
  });
}
