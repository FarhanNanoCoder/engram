import { SearchX, Shapes } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PageContainer } from '@/components/PageContainer';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { readFilters, writeFilters, type ArtifactFilters } from '@/features/artifacts/library/filters';
import { LibraryCard } from '@/features/artifacts/library/LibraryCard';
import { LibraryToolbar } from '@/features/artifacts/library/LibraryToolbar';
import { useArtifacts } from '@/hooks/useArtifacts';
import { cn } from '@/lib/utils';

const VIEW_KEY = 'engram.artifacts.view';

export function ArtifactsPage() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const [grid, setGrid] = useState(() => localStorage.getItem(VIEW_KEY) !== 'list');
  const list = useArtifacts(filters);
  const items = list.data?.pages.flatMap((page) => page.items);
  const total = list.data?.pages.at(-1)?.total ?? 0;
  const filtered = Boolean(filters.q || filters.type || filters.chat);
  const layout = cn('grid gap-3', grid && 'gap-4 sm:grid-cols-2 lg:grid-cols-3');

  const change = (patch: Partial<ArtifactFilters>) =>
    setParams(writeFilters({ ...filters, ...patch }), { replace: true });

  function changeView(next: boolean) {
    localStorage.setItem(VIEW_KEY, next ? 'grid' : 'list');
    setGrid(next);
  }

  return (
    <PageContainer title="Artifacts" description="Pages, diagrams, documents and code that Engram created for you.">
      <LibraryToolbar filters={filters} onChange={change} grid={grid} onGridChange={changeView} />
      <ErrorBanner error={list.error}>
        <Button variant="outline" size="sm" onClick={() => list.refetch()}>
          Retry
        </Button>
      </ErrorBanner>
      {list.isLoading && (
        <div className={layout} role="status" aria-label="Loading artifacts">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className={cn('rounded-xl', grid ? 'h-56' : 'h-20')} />
          ))}
        </div>
      )}
      {items?.length === 0 &&
        (filtered ? (
          <EmptyState title="No matches" icon={SearchX}>
            No artifact fits these filters.{' '}
            <Button variant="link" className="h-auto p-0" onClick={() => change({ q: '', type: '', chat: '' })}>
              Clear filters
            </Button>
          </EmptyState>
        ) : (
          <EmptyState title="No artifacts yet" icon={Shapes}>
            Ask Engram to create a page, diagram or document.
            <Button asChild className="mx-auto mt-3 flex w-fit">
              <Link to="/">Go to chat</Link>
            </Button>
          </EmptyState>
        ))}
      {items && items.length > 0 && (
        <>
          <p className="text-muted-foreground -mb-3 text-xs" aria-live="polite">
            {items.length} of {total}
          </p>
          <ul className={cn(layout, list.isPlaceholderData && 'opacity-60')}>
            {items.map((artifact) => (
              <LibraryCard key={artifact.id} artifact={artifact} grid={grid} />
            ))}
          </ul>
          {list.hasNextPage && (
            <Button
              variant="outline"
              className="self-center"
              disabled={list.isFetchingNextPage}
              onClick={() => list.fetchNextPage()}
            >
              {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
            </Button>
          )}
        </>
      )}
    </PageContainer>
  );
}
