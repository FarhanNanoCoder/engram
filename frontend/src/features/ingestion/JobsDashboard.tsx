import { Activity } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDocuments } from '@/hooks/useDocuments';
import { useJobs } from '@/hooks/useJobs';
import { useRetryJob } from '@/hooks/useRetryJob';
import { JOB_STATUSES } from './jobStatuses';
import { JobsTable } from './JobsTable';
import { StatusCounts } from './StatusCounts';

export function JobsDashboard() {
  const [status, setStatus] = useState('ALL');
  const { data: jobs = [], error, isLoading } = useJobs();
  const { data: documents = [] } = useDocuments();
  const retry = useRetryJob();
  const visible = status === 'ALL' ? jobs : jobs.filter((job) => job.status === status);

  return (
    <>
      <StatusCounts jobs={jobs} />
      <ErrorBanner error={error} />
      <Tabs value={status} onValueChange={setStatus}>
        <TabsList aria-label="Filter jobs by status" className="max-w-full overflow-x-auto">
          {['ALL', ...JOB_STATUSES].map((value) => (
            <TabsTrigger key={value} value={value} className="capitalize">
              {value.toLowerCase()}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={status}>
          <Card>
            <CardContent>
              {isLoading && <Skeleton className="h-32" role="status" aria-label="Loading" />}
              {!isLoading && visible.length === 0 && <EmptyState title="No ingestion jobs" icon={Activity} />}
              {visible.length > 0 && (
                <JobsTable
                  jobs={visible}
                  documentNames={new Map(documents.map((doc) => [doc.id, doc.name]))}
                  retrying={retry.isPending}
                  onRetry={(id) =>
                    retry.mutate(id, {
                      onSuccess: () => toast.success('Job re-queued'),
                      onError: (failure) => toast.error(failure.message),
                    })
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
