import { useEffect, useRef } from 'react';
import type { DocView } from '../engine/types.ts';
import upload from '../scenarios/data/upload.json' with { type: 'json' };

const STAGES = ['extracting', 'chunking', 'embedding', 'indexing', 'finalizing'];
const COLORS = ['var(--ctx-history)', 'var(--ctx-completion)', 'var(--ctx-tool-results)'];
const STATUS = { PENDING: 'text-warning', PROCESSING: 'text-info', COMPLETED: 'text-success', FAILED: 'text-destructive' };
const lines = upload.text.trimEnd().split('\n');

/** The sample file line by line, with a bar for every chunk that holds the line. */
function ChunkMap({ embedded }: { embedded: boolean }) {
  return (
    <ol className="font-mono text-[10.5px] leading-[18px]">
      {lines.map((line, i) => {
        const at = i + 1;
        const inside = upload.chunks.filter((c) => at >= c.start && at <= c.end);
        const starts = upload.chunks.find((c) => c.start === at);
        return (
          <li key={at}>
            {starts && (
              <p className="mt-1 font-sans text-[11px] font-bold" style={{ color: COLORS[starts.sequence] }}>
                chunk {starts.sequence} · lines {starts.start}-{starts.end} · {starts.tokens} tokens{embedded && ' · 1024 numbers'}
              </p>
            )}
            <div className={`flex gap-1.5 ${inside.length > 1 ? 'bg-warning/25' : ''}`}>
              {upload.chunks.map((c) => (
                <span key={c.sequence} className="w-1 shrink-0" style={{ background: inside.includes(c) ? COLORS[c.sequence] : undefined }} />
              ))}
              <span className="text-muted-foreground w-5 shrink-0 text-right">{at}</span>
              <span className="truncate">{line || ' '}</span>
              {inside.length > 1 && <span className="ml-auto shrink-0 pr-1 font-sans font-bold">overlap</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function DocumentPreview({ doc }: { doc: DocView }) {
  const at = STAGES.indexOf(doc.stage ?? '');
  const scroller = useRef<HTMLDivElement>(null);
  const showMap = Boolean(doc.cut);
  useEffect(() => {
    // bring the first overlap into view
    const map = scroller.current;
    if (map && showMap) map.scrollTop = Math.max((upload.chunks[1].start - 4) * 18, 0);
  }, [showMap]);

  return (
    <div className="bg-card flex h-full flex-col overflow-hidden rounded-2xl border">
      <div className="space-y-1.5 border-b px-3 py-2">
        <div className="flex items-center gap-2 text-sm">
          <h3 className="truncate font-bold">{doc.name}</h3>
          <span className={`rounded-full border px-2 text-[11px] font-extrabold ${STATUS[doc.status]}`}>{doc.status}</span>
          <span className="text-muted-foreground ml-auto truncate text-xs">{doc.error ?? doc.note}</span>
        </div>
        <ol className="grid grid-cols-5 gap-1">
          {STAGES.map((stage, i) => (
            <li key={stage} className="text-center text-[10px] font-bold">
              <span className={`mb-0.5 block h-1.5 rounded-full ${i <= at ? (doc.status === 'FAILED' && i === at ? 'bg-destructive' : 'bg-primary') : 'bg-muted'}`} />
              <span className={i <= at ? '' : 'text-muted-foreground'}>{stage}</span>
            </li>
          ))}
        </ol>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-2">
        {showMap ? (
          <ChunkMap embedded={Boolean(doc.embedded)} />
        ) : (
          <p className="text-muted-foreground p-4 text-center text-sm">
            {doc.chunkCount ? `${doc.chunkCount} chunks are now searchable.` : 'The worker does the slow part; this page just shows the document status.'}
          </p>
        )}
      </div>
    </div>
  );
}
