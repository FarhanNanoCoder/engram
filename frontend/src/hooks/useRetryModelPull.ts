import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { retryModelPull } from '../api/customModels';
import { useInvalidateCustomModels } from './useInvalidateCustomModels';

export function useRetryModelPull() {
  const invalidate = useInvalidateCustomModels();
  return useMutation({
    mutationFn: retryModelPull,
    onSuccess: invalidate,
    onError: (error) => toast.error(error.message),
  });
}
