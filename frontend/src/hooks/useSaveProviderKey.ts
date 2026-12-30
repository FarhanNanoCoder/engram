import { useMutation } from '@tanstack/react-query';
import { saveProviderKey } from '../api/settings';
import { useInvalidateProviders } from './useInvalidateProviders';

export function useSaveProviderKey() {
  const invalidate = useInvalidateProviders();
  // gcTime 0 so the submitted key does not linger in the mutation cache after reset.
  return useMutation({ mutationFn: saveProviderKey, onSuccess: invalidate, gcTime: 0 });
}
