import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { CodeView } from '@/features/chat/markdown/CodeView';
import { useTheme } from '@/hooks/useTheme';
import { ArtifactFrame } from './ArtifactFrame';
import { svgDocument } from './documents';

let renders = 0;

export function MermaidDiagram({ source, title }: { source: string; title: string }) {
  const { theme } = useTheme();
  const [result, setResult] = useState<{ svg?: string; error?: string }>({});

  useEffect(() => {
    let stale = false;
    async function draw() {
      const { default: mermaid } = await import('mermaid');
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        theme: theme === 'dark' ? 'dark' : 'default',
        // The frame that shows the diagram has no web fonts, so measure with what it will use.
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      });
      return (await mermaid.render(`artifact-mermaid-${++renders}`, source)).svg;
    }
    draw().then(
      (svg) => !stale && setResult({ svg }),
      (error: unknown) => !stale && setResult({ error: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      stale = true;
    };
  }, [source, theme]);

  if (result.error) {
    return (
      <div className="flex h-full flex-col">
        <pre role="alert" className="text-warning bg-muted/50 max-h-40 shrink-0 overflow-auto border-b px-4 py-3 text-xs whitespace-pre-wrap">
          Could not draw this diagram. {result.error}
        </pre>
        <CodeView code={source} language="text" lineNumbers className="min-h-0 flex-1 content-start items-start" />
      </div>
    );
  }
  if (!result.svg) return <Skeleton className="m-4 h-64" aria-label="Drawing diagram" />;
  return <ArtifactFrame title={title} srcdoc={svgDocument(result.svg, theme === 'dark' ? 'dark' : 'light')} sandbox="" className="bg-transparent" />;
}
