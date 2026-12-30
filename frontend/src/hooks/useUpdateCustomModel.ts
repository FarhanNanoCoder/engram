import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { updateCustomModel } from '../api/customModels';
import { useInvalidateCustomModels } from './useInvalidateCustomModels';

export function useUpdateCustomModel() {
  const invalidate = useInvalidateCustomModels();
  return useMutation({
    mutationFn: updateCustomModel,
    onSuccess: () => {
      toast.success('Model renamed.');
      return invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
}
