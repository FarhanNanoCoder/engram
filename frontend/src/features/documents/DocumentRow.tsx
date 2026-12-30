import { Button } from '../../components/ui/Button/Button';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { formatDate } from '../../lib/format';
import type { DocumentOut } from '../../types/api';

interface Props {
  document: DocumentOut;
  busy: boolean;
  onReindex: () => void;
  onDelete: () => void;
}

export function DocumentRow({ document, busy, onReindex, onDelete }: Props) {
  const inFlight = document.status === 'PENDING' || document.status === 'PROCESSING';
  return (
    <tr>
      <td>{document.name}</td>
      <td>{document.source_type}</td>
      <td>
        <StatusBadge status={document.status} />
        {document.error_message && <div className="error-text">{document.error_message}</div>}
      </td>
      <td>{document.chunk_count}</td>
      <td className="muted">{(inFlight && document.latest_job?.stage) || '-'}</td>
      <td className="muted">{formatDate(document.created_at)}</td>
      <td>
        <div className="row">
          <Button disabled={busy || inFlight} onClick={onReindex}>
            Reindex
          </Button>
          <Button variant="danger" disabled={busy} onClick={onDelete}>
            Delete
          </Button>
        </div>
      </td>
    </tr>
  );
}
