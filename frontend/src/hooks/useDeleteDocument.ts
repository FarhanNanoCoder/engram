import { useMutation } from '@tanstack/react-query';
import { deleteDocument } from '../api/documents';
import { useInvalidateIngestion } from './useInvalidateIngestion';

export function useDeleteDocument() {
  const invalidate = useInvalidateIngestion();
  return useMutation({ mutationFn: deleteDocument, onSuccess: invalidate });
}
