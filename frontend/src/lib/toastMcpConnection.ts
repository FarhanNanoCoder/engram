import { toast } from 'sonner';
import type { McpServerOut } from '../types/api';

export function toastMcpConnection({ id, name, status, tools }: McpServerOut, action: string) {
  if (status === 'error') toast.error(`${name} ${action}, but the connection failed.`, { id });
  else toast.success(`${name} ${action}. ${tools.length} tools available.`, { id });
}
