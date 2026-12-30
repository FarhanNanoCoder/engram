import { ErrorBanner } from '../components/ui/ErrorBanner/ErrorBanner';
import { PageContainer } from '../components/ui/PageContainer/PageContainer';
import { Spinner } from '../components/ui/Spinner/Spinner';
import { SearchForm } from '../features/search/SearchForm';
import { SearchResults } from '../features/search/SearchResults';
import { useSearch } from '../hooks/useSearch';

export function SearchPage() {
  const search = useSearch();
  return (
    <PageContainer title="Semantic search">
      <SearchForm pending={search.isPending} onSearch={search.mutate} />
      <ErrorBanner error={search.error} />
      {search.isPending && <Spinner label="Searching" />}
      {search.data && <SearchResults response={search.data} />}
    </PageContainer>
  );
}
