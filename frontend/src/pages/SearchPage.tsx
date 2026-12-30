import { ErrorBanner } from '@/components/ErrorBanner';
import { PageContainer } from '@/components/PageContainer';
import { Skeleton } from '@/components/ui/skeleton';
import { SearchForm } from '@/features/search/SearchForm';
import { SearchResults } from '@/features/search/SearchResults';
import { useSearch } from '@/hooks/useSearch';

export function SearchPage() {
  const search = useSearch();
  return (
    <PageContainer title="Semantic search" description="Query indexed chunks directly, without the model.">
      <SearchForm pending={search.isPending} onSearch={search.mutate} />
      <ErrorBanner error={search.error} />
      {search.isPending && (
        <div className="flex flex-col gap-4" role="status" aria-label="Searching">
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
      )}
      {search.data && <SearchResults response={search.data} />}
    </PageContainer>
  );
}
