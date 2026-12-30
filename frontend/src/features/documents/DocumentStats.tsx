import { Blocks, CircleCheck, CircleX, FileText } from 'lucide-react';
import { StatCard } from '@/components/StatCard';
import { useDocuments } from '@/hooks/useDocuments';

export function DocumentStats() {
  const { data: documents = [] } = useDocuments();
  const count = (status: string) => documents.filter((doc) => doc.status === status).length;
  const repositories = documents.filter((doc) => doc.source_type === 'github').length;

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatCard label="Documents" value={documents.length} hint={`${repositories} repositories`} icon={FileText} tone="text-link" />
      <StatCard label="Indexed" value={count('COMPLETED')} hint="Ready to search" icon={CircleCheck} tone="text-success" />
      <StatCard
        label="Chunks"
        value={documents.reduce((sum, doc) => sum + doc.chunk_count, 0)}
        hint="In the vector index"
        icon={Blocks}
        tone="text-info"
      />
      <StatCard label="Failed" value={count('FAILED')} hint="Need attention" icon={CircleX} tone="text-destructive" />
    </div>
  );
}
