import { SearchX } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { formatDuration } from '@/lib/format';
import type { SearchResponse } from '@/types/api';
import { SearchResultCard } from './SearchResultCard';

export function SearchResults({ response }: { response: SearchResponse }) {
  if (!response.results.length) {
    return (
      <EmptyState title="No matches" icon={SearchX}>
        Try a broader query or a lower score threshold.
      </EmptyState>
    );
  }
  return (
    <>
      <div className="text-muted-foreground text-sm" role="status">
        {response.count} results in {formatDuration(response.latency_ms)}
      </div>
      {response.results.map((result) => (
        <SearchResultCard key={result.chunk_id} result={result} />
      ))}
    </>
  );
}
