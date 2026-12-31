import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from '../api/client';
import { saveThreadMemory } from '../api/memory';
import type { ThreadMemoryUpdate } from '../types/api';
import { queryKeys } from './queryKeys';

export function useSaveThreadMemory(conversationId: string) {
  const client = useQueryClient();
  const queryKey = queryKeys.memory(conversationId);
  return useMutation({
    mutationFn: (body: ThreadMemoryUpdate & { version: number }) => saveThreadMemory(conversationId, body),
    onSuccess: async (memory) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, memory);
      toast.success('Memory saved.');
    },
    // A conflict is shown in the sheet, next to the draft.
    onError: (error) => {
      if (!(error instanceof ApiError && error.status === 409)) toast.error(error.message);
    },
  });
}
