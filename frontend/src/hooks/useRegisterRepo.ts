import { useMutation } from '@tanstack/react-query';
import { registerRepository } from '../api/documents';
import { useInvalidateIngestion } from './useInvalidateIngestion';

export function useRegisterRepo() {
  const invalidate = useInvalidateIngestion();
  return useMutation({ mutationFn: registerRepository, onSuccess: invalidate });
}
