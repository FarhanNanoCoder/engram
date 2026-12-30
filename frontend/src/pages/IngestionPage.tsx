import { PageContainer } from '../components/ui/PageContainer/PageContainer';
import { JobsDashboard } from '../features/ingestion/JobsDashboard';

export function IngestionPage() {
  return (
    <PageContainer title="Ingestion status">
      <JobsDashboard />
    </PageContainer>
  );
}
