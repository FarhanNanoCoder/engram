import { useMutation } from '@tanstack/react-query';
import { uploadDocument } from '../api/documents';
import { useInvalidateIngestion } from './useInvalidateIngestion';

export function useUploadDocument() {
  const invalidate = useInvalidateIngestion();
  return useMutation({ mutationFn: uploadDocument, onSuccess: invalidate });
}
