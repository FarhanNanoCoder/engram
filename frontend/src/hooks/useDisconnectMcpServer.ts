import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { disconnectMcpOAuth } from '../api/mcp';
import { useInvalidateMcpServers } from './useInvalidateMcpServers';

export function useDisconnectMcpServer() {
  const invalidate = useInvalidateMcpServers();
  return useMutation({
    mutationFn: disconnectMcpOAuth,
    onSuccess: ({ name }) => {
      toast.success(`Signed out of ${name}.`);
      return invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
}
