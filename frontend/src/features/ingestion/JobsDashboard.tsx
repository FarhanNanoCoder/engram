import { useState } from 'react';
import { Card } from '../../components/ui/Card/Card';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import { useDocuments } from '../../hooks/useDocuments';
import { useJobs } from '../../hooks/useJobs';
import { useRetryJob } from '../../hooks/useRetryJob';
import type { JobStatus } from '../../types/api';
import { JobsTable } from './JobsTable';
import { StatusCounts } from './StatusCounts';

export function JobsDashboard() {
  const [status, setStatus] = useState<JobStatus | null>(null);
  const { data: jobs = [], error, isLoading } = useJobs();
  const { data: documents = [] } = useDocuments();
  const retry = useRetryJob();
  const visible = status ? jobs.filter((job) => job.status === status) : jobs;

  return (
    <>
      <StatusCounts jobs={jobs} selected={status} onSelect={setStatus} />
      <ErrorBanner error={error ?? retry.error} />
      <Card>
        {isLoading && <Spinner />}
        {!isLoading && visible.length === 0 && <EmptyState title="No ingestion jobs" />}
        {visible.length > 0 && (
          <JobsTable
            jobs={visible}
            documentNames={new Map(documents.map((doc) => [doc.id, doc.name]))}
            retrying={retry.isPending}
            onRetry={(id) => retry.mutate(id)}
          />
        )}
      </Card>
    </>
  );
}
