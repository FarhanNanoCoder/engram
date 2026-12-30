import { PageContainer } from '@/components/PageContainer';
import { DocumentStats } from '@/features/documents/DocumentStats';
import { DocumentTable } from '@/features/documents/DocumentTable';
import { GithubRepoForm } from '@/features/documents/GithubRepoForm';
import { UploadDropzone } from '@/features/documents/UploadDropzone';

export function DocumentsPage() {
  return (
    <PageContainer title="Documents" description="Upload files and index repositories.">
      <DocumentStats />
      <div className="grid gap-4 lg:grid-cols-2">
        <UploadDropzone />
        <GithubRepoForm />
      </div>
      <DocumentTable />
    </PageContainer>
  );
}
