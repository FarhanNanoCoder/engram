import { Button } from '../../components/ui/Button/Button';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { formatDate } from '../../lib/format';
import type { JobOut } from '../../types/api';

interface Props {
  jobs: JobOut[];
  documentNames: Map<string, string>;
  retrying: boolean;
  onRetry: (jobId: string) => void;
}

export function JobsTable({ jobs, documentNames, retrying, onRetry }: Props) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {['Document', 'Status', 'Stage', 'Retries', 'Created', 'Error', 'Actions'].map((heading) => (
              <th key={heading} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id}>
              <td>{documentNames.get(job.document_id) ?? job.document_id.slice(0, 8)}</td>
              <td>
                <StatusBadge status={job.status} />
              </td>
              <td className="muted">{job.stage ?? '-'}</td>
              <td>
                {job.retry_count}/{job.max_retries}
              </td>
              <td className="muted">{formatDate(job.created_at)}</td>
              <td className="error-text">{job.error_message}</td>
              <td>
                {job.status === 'FAILED' && (
                  <Button disabled={retrying} onClick={() => onRetry(job.id)}>
                    Retry
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
