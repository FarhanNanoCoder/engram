import { PageContainer } from '../components/ui/PageContainer/PageContainer';
import { DocumentTable } from '../features/documents/DocumentTable';
import { GithubRepoForm } from '../features/documents/GithubRepoForm';
import { UploadDropzone } from '../features/documents/UploadDropzone';
import styles from './DocumentsPage.module.css';

export function DocumentsPage() {
  return (
    <PageContainer title="Documents">
      <div className={styles.sources}>
        <UploadDropzone />
        <GithubRepoForm />
      </div>
      <DocumentTable />
    </PageContainer>
  );
}
