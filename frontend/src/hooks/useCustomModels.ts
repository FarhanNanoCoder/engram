import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { listCustomModels } from '../api/customModels';
import { queryKeys } from './queryKeys';

export function useCustomModels() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.customModels,
    queryFn: listCustomModels,
    refetchInterval: ({ state }) => (state.data?.some((model) => model.status === 'pulling') ? 1000 : false),
  });
  const pulling = query.data?.filter((model) => model.status === 'pulling').length;

  // A finished download becomes selectable in chat.
  useEffect(() => {
    void client.invalidateQueries({ queryKey: queryKeys.models });
  }, [client, pulling]);

  return query;
}
