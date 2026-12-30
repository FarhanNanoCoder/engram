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
  Connected: SUCCESS,
  Running: SUCCESS,
  'Not set up': WARNING,
  Unreachable: DANGER,
  'Not reachable': DANGER,
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="secondary" className={TONES[status]}>
      {status}
    </Badge>
  );
}
