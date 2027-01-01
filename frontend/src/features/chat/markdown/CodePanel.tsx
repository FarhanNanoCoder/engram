import { Download, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { ArtifactDetail } from '@/features/artifacts/ArtifactDetail';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { DOCKED_QUERY } from '@/hooks/usePanel';
import { blockSize, blockTitle, fileName, type CodeSnippet } from './codeInfo';
import { useCodePanel } from './codePanelStore';
import { CodeView } from './CodeView';
import { CopyButton } from './CopyButton';
import { ResizeHandle } from './ResizeHandle';
import { usePanelWidth } from './usePanelWidth';

export function CodePanel() {
  const { snippet, artifact, close } = useCodePanel();
  const docked = useMediaQuery(DOCKED_QUERY);
  const reduced = useReducedMotion();
  const open = snippet !== null || artifact !== null;
  const { width, max, measure, resize, reset } = usePanelWidth();
  const [dragging, setDragging] = useState(false);

  // Leaving the conversation closes its block.
  const closeRef = useRef(close);
  useEffect(() => () => closeRef.current(), []);

  // The sheet handles Escape and focus itself; the docked panel has to.
  useEffect(() => {
    if (!open || !docked) return;
    const opener = document.activeElement as HTMLElement | null;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) closeRef.current();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (document.activeElement === document.body) opener?.focus();
    };
  }, [open, docked]);

  const content = artifact ? (
    <ArtifactDetail key={artifact.id} selection={artifact} onClose={close} />
  ) : (
    snippet && <Detail snippet={snippet} onClose={close} />
  );

  if (!docked) {
    return (
      <Sheet open={open} onOpenChange={(next) => !next && close()}>
        <SheetContent showCloseButton={false} className="w-full gap-0 sm:max-w-xl">
          <SheetTitle className="sr-only">{artifact ? 'Artifact' : 'Code'}</SheetTitle>
          <SheetDescription className="sr-only">Full view with copy and download</SheetDescription>
          {content}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          ref={measure}
          aria-label={artifact ? 'Artifact' : 'Code'}
          className="bg-card relative shrink-0 overflow-hidden border-l"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: reduced || dragging ? 0 : 0.2 }}
        >
          <ResizeHandle width={width} max={max} onResize={resize} onReset={reset} onDragging={setDragging} />
          <div className="flex h-full flex-col" style={{ width }}>
            {content}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function Detail({ snippet, onClose }: { snippet: CodeSnippet; onClose: () => void }) {
  function download() {
    const url = URL.createObjectURL(new Blob([snippet.code], { type: 'text/plain' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: fileName(snippet.language) });
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <header className="flex shrink-0 items-center gap-1 border-b py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1 leading-5">
          <h2 className="truncate text-sm font-semibold">{blockTitle(snippet)}</h2>
          {blockTitle(snippet) !== blockSize(snippet) && <p className="text-muted-foreground text-xs">{blockSize(snippet)}</p>}
        </div>
        <CopyButton code={snippet.code} />
        <Button type="button" variant="ghost" size="xs" className="text-muted-foreground" onClick={download}>
          <Download />
          Download
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close code panel" title="Close (Esc)" onClick={onClose}>
          <X />
        </Button>
      </header>
      <CodeView key={snippet.code} {...snippet} lineNumbers className="min-h-0 flex-1 content-start items-start" />
    </>
  );
}
