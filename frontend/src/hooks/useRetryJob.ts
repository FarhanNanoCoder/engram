import { useMutation } from '@tanstack/react-query';
import { retryJob } from '../api/ingestion';
import { useInvalidateIngestion } from './useInvalidateIngestion';

export function useRetryJob() {
  const invalidate = useInvalidateIngestion();
  return useMutation({ mutationFn: retryJob, onSuccess: invalidate });
}
