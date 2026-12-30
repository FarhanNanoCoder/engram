import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { deleteMcpServer } from '../api/mcp';
import { useInvalidateMcpServers } from './useInvalidateMcpServers';

export function useDeleteMcpServer() {
  const invalidate = useInvalidateMcpServers();
  return useMutation({
    mutationFn: deleteMcpServer,
    onSuccess: () => {
      toast.success('Server deleted.');
      return invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
}
