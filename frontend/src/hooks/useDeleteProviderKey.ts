import { useMutation } from '@tanstack/react-query';
import { deleteProviderKey } from '../api/settings';
import { useInvalidateProviders } from './useInvalidateProviders';

export function useDeleteProviderKey() {
  const invalidate = useInvalidateProviders();
  return useMutation({ mutationFn: deleteProviderKey, onSuccess: invalidate });
}
