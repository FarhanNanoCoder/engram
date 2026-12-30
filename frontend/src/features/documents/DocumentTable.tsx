import { Card } from '../../components/ui/Card/Card';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import { useDeleteDocument } from '../../hooks/useDeleteDocument';
import { useDocuments } from '../../hooks/useDocuments';
import { useReindexDocument } from '../../hooks/useReindexDocument';
import { DocumentRow } from './DocumentRow';

export function DocumentTable() {
  const { data, error, isLoading } = useDocuments();
  const remove = useDeleteDocument();
  const reindex = useReindexDocument();

  return (
    <Card>
      <h2>Indexed documents</h2>
      <ErrorBanner error={error ?? remove.error ?? reindex.error} />
      {isLoading && <Spinner />}
      {data?.length === 0 && (
        <EmptyState title="No documents yet">Upload a file or index a repository.</EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {['Name', 'Type', 'Status', 'Chunks', 'Stage', 'Created', 'Actions'].map((heading) => (
                  <th key={heading} scope="col">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((document) => (
                <DocumentRow
                  key={document.id}
                  document={document}
                  busy={remove.isPending || reindex.isPending}
                  onReindex={() => reindex.mutate(document.id)}
                  onDelete={() => {
                    if (window.confirm(`Delete "${document.name}" and its index?`)) remove.mutate(document.id);
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
