import { useQuery } from '@tanstack/react-query';
import { listJobs } from '../api/ingestion';
import { queryKeys } from './queryKeys';

export function useJobs() {
  return useQuery({
    queryKey: queryKeys.jobs,
    queryFn: listJobs,
    refetchInterval: (query) =>
      query.state.data?.some((job) => job.status === 'QUEUED' || job.status === 'RUNNING') ? 2000 : 15000,
  });
}
