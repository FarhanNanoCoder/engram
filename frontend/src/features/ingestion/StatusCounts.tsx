import type { JobOut, JobStatus } from '../../types/api';
import styles from './StatusCounts.module.css';

export const JOB_STATUSES: JobStatus[] = ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED'];

interface Props {
  jobs: JobOut[];
  selected: JobStatus | null;
  onSelect: (status: JobStatus | null) => void;
}

export function StatusCounts({ jobs, selected, onSelect }: Props) {
  return (
    <div className={styles.counts} role="group" aria-label="Filter jobs by status">
      {[null, ...JOB_STATUSES].map((status) => (
        <button
          key={status ?? 'ALL'}
          type="button"
          className={styles.count}
          aria-pressed={selected === status}
          onClick={() => onSelect(status)}
        >
          <strong>{status ? jobs.filter((job) => job.status === status).length : jobs.length}</strong>
          <span>{status ?? 'ALL'}</span>
        </button>
      ))}
    </div>
  );
}
