import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArtifactTitle } from '@/features/artifacts/library/ArtifactTitle';
import { formatBytes } from '@/features/artifacts/library/filters';
import { ViewerActions } from '@/features/artifacts/library/ViewerActions';
import { artifactLabel } from '@/features/artifacts/meta';
import { ArtifactRenderer } from '@/features/artifacts/render/ArtifactRenderer';
import { useArtifact } from '@/hooks/useArtifact';
import { formatRelative } from '@/lib/format';

export function ArtifactPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const version = Number(params.get('version')) || undefined;
  const { data, error } = useArtifact(id, version);
  const [mode, setMode] = useState<'preview' | 'code'>('preview');
  const latest = data && Math.max(...data.versions.map((item) => item.version));

  function pickVersion(next: string) {
    setParams(Number(next) === latest ? {} : { version: next }, { replace: true });
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 flex-col gap-2 border-b px-4 py-3">
        <nav aria-label="Breadcrumb" className="text-muted-foreground flex items-center gap-1 text-xs">
          <Link to="/artifacts" className="text-link font-semibold hover:underline">
            Artifacts
          </Link>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <span className="truncate">{data?.title ?? '…'}</span>
        </nav>
        {data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <ArtifactTitle key={data.id} id={data.id} title={data.title} />
                <p className="text-muted-foreground text-xs">
                  {[
                    artifactLabel(data.type, data.language),
                    formatBytes(data.size_bytes),
                    `updated ${formatRelative(data.updated_at)}`,
                    data.conversation_title,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <ViewerActions artifact={data} />
            </div>
            <div className="flex items-center justify-between gap-2">
              {data.type === 'code' ? (
                <span />
              ) : (
                <Tabs value={mode} onValueChange={(next) => setMode(next as 'preview' | 'code')}>
                  <TabsList>
                    <TabsTrigger value="preview">Preview</TabsTrigger>
                    <TabsTrigger value="code">Code</TabsTrigger>
                  </TabsList>
                </Tabs>
              )}
              <Select value={String(version ?? latest)} onValueChange={pickVersion}>
                <SelectTrigger size="sm" aria-label="Version">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  {data.versions.map((item) => (
                    <SelectItem key={item.version} value={String(item.version)}>
                      v{item.version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        )}
      </header>
      <ErrorBanner error={error} />
      {!data && !error && <Skeleton className="m-4 flex-1" role="status" aria-label="Loading artifact" />}
      {data && (
        <div className="min-h-0 flex-1">
          <ArtifactRenderer artifact={data} mode={mode} />
        </div>
      )}
    </div>
  );
}
