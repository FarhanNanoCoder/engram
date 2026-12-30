import { Badge } from '@/components/ui/badge';

const SUCCESS = 'bg-success/15 text-success';
const WARNING = 'bg-warning/15 text-warning';
const ACTIVE = 'bg-info/15 text-info';
const DANGER = 'bg-destructive/15 text-destructive';

const TONES: Record<string, string> = {
  COMPLETED: SUCCESS,
  PENDING: WARNING,
  QUEUED: WARNING,
  PROCESSING: ACTIVE,
  RUNNING: ACTIVE,
  FAILED: DANGER,
  'Configured (saved)': SUCCESS,
  'Configured (env)': SUCCESS,
  'Not configured': WARNING,
  Available: SUCCESS,
  Unavailable: DANGER,
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="secondary" className={TONES[status]}>
      {status}
    </Badge>
  );
}
