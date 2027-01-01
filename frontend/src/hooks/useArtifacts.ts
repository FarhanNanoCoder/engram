import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { listArtifacts } from '../api/artifacts';
import { listQuery, type ArtifactFilters } from '../features/artifacts/library/filters';
import { queryKeys } from './queryKeys';

export function useArtifacts(filters: ArtifactFilters) {
  return useInfiniteQuery({
    queryKey: queryKeys.artifactList(filters),
    queryFn: ({ pageParam }) => listArtifacts(listQuery(filters, pageParam)),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, page) => count + page.items.length, 0);
      return last.items.length && loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
}
