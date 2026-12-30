import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { updateMcpServer } from '../api/mcp';
import { toastMcpConnection } from '../lib/toastMcpConnection';
import { useInvalidateMcpServers } from './useInvalidateMcpServers';

export function useUpdateMcpServer() {
  const invalidate = useInvalidateMcpServers();
  return useMutation({
    mutationFn: updateMcpServer,
    gcTime: 0,
    onSuccess: (server) => {
      toastMcpConnection(server, 'updated');
      return invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
}
