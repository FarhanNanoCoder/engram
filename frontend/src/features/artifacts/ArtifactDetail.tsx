import { Download, ExternalLink, X } from 'lucide-react';
import { useState } from 'react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCodePanel, type ArtifactSelection } from '@/features/chat/markdown/codePanelStore';
import { CopyButton } from '@/features/chat/markdown/CopyButton';
import { useArtifact } from '@/hooks/useArtifact';
import type { ArtifactDetail as Artifact } from '@/types/api';
import { artifactIcon, artifactLabel } from './meta';
import { ArtifactRenderer } from './render/ArtifactRenderer';
import { downloadName, htmlDocument, svgDocument, wrapperDocument } from './render/documents';

export function ArtifactDetail({ selection, onClose }: { selection: ArtifactSelection; onClose: () => void }) {
  const { data, error } = useArtifact(selection.id, selection.version);
  const panel = useCodePanel();
  const [mode, setMode] = useState<'preview' | 'code'>('preview');
  const Icon = data && artifactIcon(data.type);

  return (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b py-2 pr-2 pl-4">
        {Icon && <Icon className="text-link size-4.5 shrink-0" aria-hidden="true" />}
        <div className="min-w-0 flex-1 leading-5">
          <h2 className="truncate text-sm font-semibold">{data?.title ?? 'Artifact'}</h2>
          {data && <p className="text-muted-foreground text-xs">{artifactLabel(data.type, data.language)}</p>}
        </div>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close artifact panel" title="Close (Esc)" onClick={onClose}>
          <X />
        </Button>
      </header>
      <ErrorBanner error={error} />
      {!data && !error && <Skeleton className="m-4 h-64" aria-label="Loading artifact" />}
      {data && (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1.5">
            {data.type !== 'code' && (
              <Tabs value={mode} onValueChange={(next) => setMode(next as 'preview' | 'code')}>
                <TabsList>
                  <TabsTrigger value="preview">Preview</TabsTrigger>
                  <TabsTrigger value="code">Code</TabsTrigger>
                </TabsList>
              </Tabs>
            )}
            <div className="ml-auto flex items-center gap-1">
              <Select
                value={String(selection.version)}
                onValueChange={(next) => panel.openArtifact({ id: selection.id, version: Number(next) })}
              >
                <SelectTrigger size="sm" aria-label="Version">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  {data.versions.map(({ version }) => (
                    <SelectItem key={version} value={String(version)}>
                      v{version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <CopyButton code={data.content} />
              <Actions artifact={data} />
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <ArtifactRenderer artifact={data} mode={mode} />
          </div>
        </>
      )}
    </>
  );
}

function save(blob: Blob, consume: (url: string) => void) {
  const url = URL.createObjectURL(blob);
  consume(url);
  // A new tab needs a moment to read the blob.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function Actions({ artifact: { title, type, language, content } }: { artifact: Artifact }) {
  function download() {
    save(new Blob([content], { type: 'text/plain' }), (url) =>
      Object.assign(document.createElement('a'), { href: url, download: downloadName(title, type, language) }).click(),
    );
  }

  function openTab() {
    const page =
      type === 'html'
        ? wrapperDocument(title, htmlDocument(content), 'allow-scripts')
        : wrapperDocument(title, svgDocument(content), '');
    save(new Blob([page], { type: 'text/html' }), (url) => window.open(url, '_blank', 'noopener'));
  }

  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Download" title="Download" onClick={download}>
        <Download />
      </Button>
      {(type === 'html' || type === 'svg') && (
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Open in new tab" title="Open in new tab" onClick={openTab}>
          <ExternalLink />
        </Button>
      )}
    </>
  );
}
