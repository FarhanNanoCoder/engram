import { toast } from 'sonner';
import type { McpServerOut } from '../types/api';

export function toastMcpConnection({ id, name, status, tools }: McpServerOut, action: string) {
  if (status === 'error') toast.error(`${name} ${action}, but the connection failed.`, { id });
  else if (status === 'needs_auth') toast.info(`${name} ${action}. Sign in to connect it.`, { id });
  else toast.success(`${name} ${action}. ${tools.length} tools available.`, { id });
}
