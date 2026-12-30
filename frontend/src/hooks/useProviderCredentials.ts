import { useQuery } from '@tanstack/react-query';
import { listProviderCredentials } from '../api/settings';
import { queryKeys } from './queryKeys';

export function useProviderCredentials() {
  return useQuery({ queryKey: queryKeys.providerCredentials, queryFn: listProviderCredentials });
}
