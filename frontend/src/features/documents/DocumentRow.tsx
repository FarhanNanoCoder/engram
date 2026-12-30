import { Ellipsis, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { MotionRow } from '@/components/MotionRow';
import { StatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TableCell } from '@/components/ui/table';
import { formatDate } from '@/lib/format';
import type { DocumentOut } from '@/types/api';

interface Props {
  document: DocumentOut;
  busy: boolean;
  onReindex: () => void;
  onDelete: () => void;
}

export function DocumentRow({ document, busy, onReindex, onDelete }: Props) {
  const [confirming, setConfirming] = useState(false);
  const inFlight = document.status === 'PENDING' || document.status === 'PROCESSING';

  return (
    <MotionRow>
      <TableCell className="max-w-72 truncate font-medium" title={document.name}>
        {document.name}
      </TableCell>
      <TableCell>
        <Badge variant="outline">{document.source_type}</Badge>
      </TableCell>
      <TableCell>
        <StatusBadge status={document.status} />
        {document.error_message && (
          <div className="text-destructive mt-1 max-w-64 text-xs whitespace-normal">{document.error_message}</div>
        )}
      </TableCell>
      <TableCell className="tabular-nums">{document.chunk_count}</TableCell>
      <TableCell className="text-muted-foreground">{(inFlight && document.latest_job?.stage) || '-'}</TableCell>
      <TableCell className="text-muted-foreground">{formatDate(document.created_at)}</TableCell>
      <TableCell className="text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${document.name}`}>
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={busy || inFlight} onSelect={onReindex}>
              <RefreshCw />
              Reindex
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" disabled={busy} onSelect={() => setConfirming(true)}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={`Delete "${document.name}"?`}
          description="The document and its index are removed."
          confirmLabel="Delete"
          onConfirm={onDelete}
        />
      </TableCell>
    </MotionRow>
  );
}
