import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { McpServerOut } from '@/types/api';
import { McpServerForm } from './McpServerForm';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  server?: McpServerOut;
}

export function McpServerDialog({ open, onOpenChange, server }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{server ? 'Edit MCP server' : 'Add MCP server'}</DialogTitle>
          <DialogDescription>Remote servers only, over streamable HTTP or SSE.</DialogDescription>
        </DialogHeader>
        <McpServerForm server={server} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
