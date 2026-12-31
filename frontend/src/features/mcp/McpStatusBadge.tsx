import { motion } from 'motion/react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { McpStatus } from '@/types/api';

const STATUSES = {
  connected: { label: 'Connected', tone: 'bg-success/15 text-success', dot: 'bg-success' },
  error: { label: 'Error', tone: 'bg-destructive/15 text-destructive', dot: 'bg-destructive' },
  needs_auth: { label: 'Needs sign-in', tone: 'bg-info/15 text-info', dot: 'bg-info' },
  unknown: { label: 'Unknown', tone: 'bg-muted text-muted-foreground', dot: 'bg-muted-foreground' },
  connecting: { label: 'Connecting…', tone: 'bg-info/15 text-info', dot: 'bg-info animate-pulse' },
};

export function McpStatusBadge({ status }: { status: McpStatus | 'connecting' }) {
  const { label, tone, dot } = STATUSES[status];
  return (
    <motion.span key={status} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} role="status">
      <Badge variant="secondary" className={tone}>
        <span className={cn('size-1.5 rounded-full', dot)} aria-hidden="true" />
        {label}
      </Badge>
    </motion.span>
  );
}
