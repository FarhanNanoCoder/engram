import { useQuery } from '@tanstack/react-query';
import { getArtifact } from '../api/artifacts';
import { queryKeys } from './queryKeys';

/** One artifact at a version (latest when omitted). */
export function useArtifact(id: string, version?: number) {
  return useQuery({
    queryKey: queryKeys.artifact(id, version),
    queryFn: () => getArtifact(id, version),
    // Switching versions keeps the old one on screen; switching artifacts must not.
    placeholderData: (previous) => (previous?.id === id ? previous : undefined),
  });
}
