import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatScore } from '@/lib/format';
import type { SearchResult } from '@/types/api';

export function SearchResultCard({ result }: { result: SearchResult }) {
  return (
    <Card className="animate-in fade-in slide-in-from-bottom-2 py-4 wrap-anywhere">
      <CardContent className="flex flex-col gap-3 px-4">
        <div className="flex flex-wrap items-start gap-3">
          <span className="bg-primary/10 text-link flex size-10 shrink-0 items-center justify-center rounded-lg font-semibold uppercase" aria-hidden="true">
            {result.document_name.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{result.document_name}</h2>
            <p className="text-muted-foreground font-mono text-xs">
              {result.file_path}:{result.start_line}-{result.end_line}
            </p>
          </div>
          <Badge variant="outline">{result.chunk_type}</Badge>
          <div className="flex items-center gap-2 font-mono text-xs">
            <Progress value={result.score * 100} className="w-24" aria-label="Relevance score" />
            {formatScore(result.score)}
          </div>
        </div>
        <pre className="bg-background max-h-60 overflow-auto rounded-lg border p-3 font-mono text-xs whitespace-pre-wrap">
          {result.content}
        </pre>
      </CardContent>
    </Card>
  );
}
