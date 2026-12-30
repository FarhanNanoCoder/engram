import { Pencil, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ModelBadges } from '@/components/ModelBadges';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { useDeleteCustomModel } from '@/hooks/useDeleteCustomModel';
import { useRetryModelPull } from '@/hooks/useRetryModelPull';
import { useUpdateCustomModel } from '@/hooks/useUpdateCustomModel';
import { formatContext, formatGigabytes } from '@/lib/format';
import type { CustomModelOut } from '@/types/api';

export function CustomModelRow({ model }: { model: CustomModelOut }) {
  const { id, model_id, display_name, context_length, status, size_bytes } = model;
  const local = model.provider === 'ollama';
  const progress = model.pull_progress ?? 0;
  const details = [
    context_length && formatContext(context_length),
    model.parameters,
    model.quantization,
    size_bytes && formatGigabytes(size_bytes),
  ].filter(Boolean);
  const name = display_name ?? model_id;
  const update = useUpdateCustomModel();
  const remove = useDeleteCustomModel();
  const retry = useRetryModelPull();
  const [draft, setDraft] = useState<string | null>(null);
  const [refocus, setRefocus] = useState(false);
  const [confirming, setConfirming] = useState(false);

  function close(focusName: boolean) {
    setRefocus(focusName);
    setDraft(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = draft?.trim() || null;
    if (next !== display_name) update.mutate({ id, display_name: next });
    close(true);
  }

  return (
    <motion.li
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden border-b last:border-b-0"
    >
      <div className="flex items-center gap-3 p-1 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {draft === null ? (
              <button
                type="button"
                autoFocus={refocus}
                title="Rename"
                aria-label={`Rename ${name}`}
                className="group hover:text-link focus-visible:ring-ring rounded text-left font-medium wrap-anywhere outline-none focus-visible:ring-2"
                onClick={() => setDraft(display_name ?? '')}
              >
                {update.isPending ? (update.variables.display_name ?? model_id) : name}
                <Pencil
                  className="text-muted-foreground ml-1.5 inline size-3 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <form onSubmit={submit}>
                <Input
                  autoFocus
                  aria-label={`Display name for ${model_id}`}
                  placeholder={model_id}
                  maxLength={200}
                  className="h-8 w-64 max-w-full"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={() => close(false)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') close(true);
                  }}
                />
              </form>
            )}
            {/* Every local model is free, so the badge says nothing there. */}
            {status === 'ready' && <ModelBadges model={{ ...model, free: !local && model.free }} explain />}
          </div>
          <div className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
            {display_name && <code className="font-mono wrap-anywhere">{model_id}</code>}
            {details.length > 0 && <span>{details.join(' · ')}</span>}
          </div>
          {status === 'pulling' && (
            <div className="flex items-center gap-3 text-xs">
              <Progress value={progress} className="max-w-xs" aria-label={`Downloading ${name}`} />
              <span className="text-muted-foreground tabular-nums">Downloading {progress}%</span>
            </div>
          )}
          {status === 'error' && (
            <div className="text-destructive flex flex-wrap items-center gap-2 text-xs">
              <span role="alert">{model.pull_error ?? 'Download failed'}</span>
              <Button variant="outline" size="sm" disabled={retry.isPending} onClick={() => retry.mutate(id)}>
                Retry
              </Button>
            </div>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-destructive"
          aria-label={`Remove ${name}`}
          disabled={remove.isPending}
          onClick={() => setConfirming(true)}
        >
          <Trash2 />
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove ${name}?`}
        description={
          local
            ? 'This removes the entry from Engram. A downloaded model stays on disk.'
            : 'It will be removed from the chat model picker.'
        }
        confirmLabel="Remove"
        onConfirm={() => remove.mutate(id)}
      />
    </motion.li>
  );
}
