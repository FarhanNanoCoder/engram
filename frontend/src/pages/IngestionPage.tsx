import { PageContainer } from '@/components/PageContainer';
import { JobsDashboard } from '@/features/ingestion/JobsDashboard';

export function IngestionPage() {
  return (
    <PageContainer title="Ingestion status" description="Track parsing, embedding and indexing jobs.">
      <JobsDashboard />
    </PageContainer>
  );
}
