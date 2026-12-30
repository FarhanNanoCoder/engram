import { useQuery } from '@tanstack/react-query';
import { listDocuments } from '../api/documents';
import { queryKeys } from './queryKeys';

export function useDocuments() {
  return useQuery({
    queryKey: queryKeys.documents,
    queryFn: listDocuments,
    refetchInterval: (query) =>
      query.state.data?.some((doc) => doc.status === 'PENDING' || doc.status === 'PROCESSING')
        ? 2000
        : false,
  });
}
