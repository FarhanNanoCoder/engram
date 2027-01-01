import { useMutation, useQueryClient } from '@tanstack/react-query';
import { renameArtifact } from '../api/artifacts';
import { queryKeys } from './queryKeys';

export function useRenameArtifact() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: renameArtifact,
    // The prefix covers the lists and every cached version.
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.artifacts }),
  });
}
