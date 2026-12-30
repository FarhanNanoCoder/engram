import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createCustomModel } from '../api/customModels';
import { useInvalidateCustomModels } from './useInvalidateCustomModels';

// No error toast: the add form shows the server's message inline.
export function useCreateCustomModel() {
  const invalidate = useInvalidateCustomModels();
  return useMutation({
    mutationFn: createCustomModel,
    onSuccess: () => {
      toast.success('Model added.');
      return invalidate();
    },
  });
}
