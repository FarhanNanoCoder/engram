import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteArtifact } from '../api/artifacts';
import { queryKeys } from './queryKeys';

export function useDeleteArtifact() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteArtifact,
    onSuccess: (_, id) => {
      // Dropped, not refetched: its detail would only 404.
      client.removeQueries({ queryKey: queryKeys.artifacts, predicate: (query) => query.queryKey[2] === id });
      // A cached list still names it and would flash it on the way back to the library.
      client.removeQueries({ queryKey: queryKeys.artifacts, type: 'inactive' });
      return client.invalidateQueries({ queryKey: queryKeys.artifacts });
    },
  });
}
