import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { deleteCustomModel } from '../api/customModels';
import { useInvalidateCustomModels } from './useInvalidateCustomModels';

export function useDeleteCustomModel() {
  const invalidate = useInvalidateCustomModels();
  return useMutation({
    mutationFn: deleteCustomModel,
    onSuccess: () => {
      toast.success('Model removed.');
      return invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
}
