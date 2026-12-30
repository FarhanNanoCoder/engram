import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { refreshMcpServer } from '../api/mcp';
import { toastMcpConnection } from '../lib/toastMcpConnection';
import { useInvalidateMcpServers } from './useInvalidateMcpServers';

export function useRefreshMcpServer() {
  const invalidate = useInvalidateMcpServers();
  return useMutation({
    mutationFn: refreshMcpServer,
    onSuccess: (server) => {
      toastMcpConnection(server, 'refreshed');
      return invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
}
