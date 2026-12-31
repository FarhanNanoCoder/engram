import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { saveBackgroundModels } from '../api/backgroundModels';
import { ApiError } from '../api/client';
import type { BackgroundModels } from '../types/api';
import { queryKeys } from './queryKeys';

export function useSaveBackgroundModels() {
  const client = useQueryClient();
  const queryKey = queryKeys.backgroundModels;
  return useMutation({
    mutationFn: ({ next }: { row: keyof BackgroundModels; next: BackgroundModels }) => saveBackgroundModels(next),
    // Serialized, so a slow first save cannot overwrite a second one.
    scope: { id: 'background-models' },
    onMutate: async ({ next }) => {
      await client.cancelQueries({ queryKey });
      const previous = client.getQueryData<BackgroundModels>(queryKey);
      client.setQueryData(queryKey, next);
      return { previous };
    },
    onSuccess: (saved) => {
      client.setQueryData(queryKey, saved);
      toast.success('Background model saved.');
    },
    onError: (error, _variables, context) => {
      client.setQueryData(queryKey, context?.previous);
      // 422 is shown beside the row instead.
      if (!(error instanceof ApiError && error.status === 422)) toast.error(error.message);
    },
  });
}
