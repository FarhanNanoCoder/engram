import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createCustomModel } from '../api/customModels';
import { useInvalidateCustomModels } from './useInvalidateCustomModels';

// No error toast here: callers show the server's message where the user is looking.
export function useCreateCustomModel() {
  const invalidate = useInvalidateCustomModels();
  return useMutation({
    mutationFn: createCustomModel,
    onSuccess: (model) => {
      toast.success(model.status === 'pulling' ? 'Download started.' : 'Model added.');
      return invalidate();
    },
  });
}
