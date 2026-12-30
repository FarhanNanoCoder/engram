import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createMcpServer } from '../api/mcp';
import { toastMcpConnection } from '../lib/toastMcpConnection';
import { useInvalidateMcpServers } from './useInvalidateMcpServers';

export function useCreateMcpServer() {
  const invalidate = useInvalidateMcpServers();
  // gcTime 0 so submitted header secrets do not linger in the mutation cache.
  return useMutation({
    mutationFn: createMcpServer,
    gcTime: 0,
    onSuccess: (server) => {
      toastMcpConnection(server, 'added');
      return invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
}
