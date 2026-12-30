import { CircleCheck, CircleX, Clock, LoaderCircle } from 'lucide-react';
import { StatCard } from '@/components/StatCard';
import type { JobOut } from '@/types/api';
import { JOB_STATUSES } from './jobStatuses';

const CARDS = {
  QUEUED: { label: 'Queued', hint: 'Waiting for a worker', icon: Clock, tone: 'text-warning' },
  RUNNING: { label: 'Running', hint: 'In progress', icon: LoaderCircle, tone: 'text-info' },
  COMPLETED: { label: 'Completed', hint: 'Indexed', icon: CircleCheck, tone: 'text-success' },
  FAILED: { label: 'Failed', hint: 'Can be retried', icon: CircleX, tone: 'text-destructive' },
};

export function StatusCounts({ jobs }: { jobs: JobOut[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {JOB_STATUSES.map((status) => (
        <StatCard key={status} {...CARDS[status]} value={jobs.filter((job) => job.status === status).length} />
      ))}
    </div>
  );
}
