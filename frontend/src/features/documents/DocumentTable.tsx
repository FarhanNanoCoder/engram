import { FileText } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDeleteDocument } from '@/hooks/useDeleteDocument';
import { useDocuments } from '@/hooks/useDocuments';
import { useReindexDocument } from '@/hooks/useReindexDocument';
import { DocumentRow } from './DocumentRow';

const onError = (error: Error) => toast.error(error.message);

export function DocumentTable() {
  const { data, error, isLoading } = useDocuments();
  const remove = useDeleteDocument();
  const reindex = useReindexDocument();

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Indexed documents</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ErrorBanner error={error} />
        {isLoading && <Skeleton className="h-32" role="status" aria-label="Loading" />}
        {data?.length === 0 && (
          <EmptyState title="No documents yet" icon={FileText}>
            Upload a file or index a repository.
          </EmptyState>
        )}
        {data && data.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                {['Name', 'Type', 'Status', 'Chunks', 'Stage', 'Created'].map((heading) => (
                  <TableHead key={heading} scope="col">
                    {heading}
                  </TableHead>
                ))}
                <TableHead scope="col" className="text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <AnimatePresence initial={false}>
                {data.map((document) => (
                  <DocumentRow
                    key={document.id}
                    document={document}
                    busy={remove.isPending || reindex.isPending}
                    onReindex={() =>
                      reindex.mutate(document.id, {
                        onSuccess: () => toast.success(`Reindexing ${document.name}`),
                        onError,
                      })
                    }
                    onDelete={() =>
                      remove.mutate(document.id, {
                        onSuccess: () => toast.success(`Deleted ${document.name}`),
                        onError,
                      })
                    }
                  />
                ))}
              </AnimatePresence>
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
