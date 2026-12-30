import { useMutation } from '@tanstack/react-query';
import { reindexDocument } from '../api/documents';
import { useInvalidateIngestion } from './useInvalidateIngestion';

export function useReindexDocument() {
  const invalidate = useInvalidateIngestion();
  return useMutation({ mutationFn: reindexDocument, onSuccess: invalidate });
}
