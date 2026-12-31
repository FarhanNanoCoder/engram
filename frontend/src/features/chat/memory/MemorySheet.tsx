import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '@/api/client';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { DOCKED_QUERY, usePanel } from '@/hooks/usePanel';
import { useSaveThreadMemory } from '@/hooks/useSaveThreadMemory';
import { useThreadMemory } from '@/hooks/useThreadMemory';
import { formatDate } from '@/lib/format';
import type { ThreadMemoryUpdate } from '@/types/api';
import { cleanDraft, isChanged } from './memoryDraft';
import { MemoryEditor } from './MemoryEditor';
import { MemoryView } from './MemoryView';
import { revealMessage } from './revealMessage';

interface Props {
  conversationId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MemorySheet({ conversationId, open, onOpenChange }: Props) {
  const { data: memory, error, isLoading, refetch } = useThreadMemory(conversationId);
  const save = useSaveThreadMemory(conversationId);
  const [draft, setDraft] = useState<ThreadMemoryUpdate | null>(null);
  // The version the draft was written against; the server rejects a save over a newer one.
  const [base, setBase] = useState(0);
  const [reloaded, setReloaded] = useState(false);
  const conflict = save.error instanceof ApiError && save.error.status === 409 ? save.error : null;
  const docked = useMediaQuery(DOCKED_QUERY);
  const contextPanel = usePanel('context');
  const dirty = !!memory && !!draft && isChanged(memory, draft);

  function stopEditing() {
    setDraft(null);
    setReloaded(false);
    save.reset();
  }

  async function reload() {
    const { data } = await refetch();
    if (!data) return;
    setBase(data.version);
    setReloaded(true);
    save.reset();
  }

  function change(next: boolean) {
    if (!next) stopEditing();
    onOpenChange(next);
  }

  function showSource(messageId: string) {
    change(false);
    // Undocked, the context panel also covers the chat.
    if (!docked) contextPanel.close();
    // After the sheet has slid away.
    setTimeout(() => revealMessage(messageId), 350);
  }

  // A stray click or Escape must not throw away edits.
  const keepEdits = (event: Event) => {
    if (dirty) event.preventDefault();
  };

  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetContent className="w-full gap-0 sm:max-w-lg" onInteractOutside={keepEdits} onEscapeKeyDown={keepEdits}>
        <SheetHeader className="border-b">
          <SheetTitle>Thread memory</SheetTitle>
          <SheetDescription>What Engram keeps from older messages in this chat.</SheetDescription>
          {memory && (
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs">
              <Badge variant="secondary">v{memory.version}</Badge>
              <span className="font-mono">{memory.model}</span>
              <span>· {formatDate(memory.updated_at)}</span>
              {memory.edited_by_user && <Badge variant="outline">edited by you</Badge>}
              {!draft && (
                <Button
                  variant="outline"
                  size="sm"
                  className="ml-auto"
                  onClick={() => {
                    setDraft(cleanDraft(memory));
                    setBase(memory.version);
                  }}
                >
                  <Pencil aria-hidden="true" />
                  Edit
                </Button>
              )}
            </div>
          )}
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4 text-sm wrap-anywhere">
          <ErrorBanner error={error}>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </ErrorBanner>
          <ErrorBanner error={conflict}>
            <Button variant="outline" size="sm" onClick={reload}>
              Reload
            </Button>
          </ErrorBanner>
          {draft && memory && reloaded && (
            <details className="bg-muted/40 rounded-lg border p-3">
              <summary className="cursor-pointer font-medium">
                Latest saved memory (v{memory.version}). Saving replaces it with your edits below.
              </summary>
              <div className="flex flex-col gap-4 pt-3">
                <MemoryView memory={memory} onShowSource={showSource} />
              </div>
            </details>
          )}
          {isLoading && <Skeleton className="h-40" role="status" aria-label="Loading memory" />}
          {memory === null && (
            <p className="text-muted-foreground rounded-lg border border-dashed p-4">
              No memory yet. Engram starts one once this chat outgrows the recent-message window.
            </p>
          )}
          {memory && (draft ? <MemoryEditor draft={draft} onChange={setDraft} /> : <MemoryView memory={memory} onShowSource={showSource} />)}
        </div>
        {draft && (
          <div className="flex justify-end gap-2 border-t p-4">
            <Button variant="ghost" onClick={stopEditing}>
              Cancel
            </Button>
            <Button
              disabled={!dirty || save.isPending}
              onClick={() => save.mutate({ ...cleanDraft(draft), version: base }, { onSuccess: stopEditing })}
            >
              {save.isPending ? 'Saving' : 'Save'}
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
