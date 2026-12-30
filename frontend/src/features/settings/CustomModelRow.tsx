import { Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ModelBadges } from '@/components/ModelBadges';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDeleteCustomModel } from '@/hooks/useDeleteCustomModel';
import { useUpdateCustomModel } from '@/hooks/useUpdateCustomModel';
import type { CustomModelOut } from '@/types/api';

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

export function CustomModelRow({ model }: { model: CustomModelOut }) {
  const { id, model_id, display_name, context_length } = model;
  const name = display_name ?? model_id;
  const update = useUpdateCustomModel();
  const remove = useDeleteCustomModel();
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
                className="hover:text-link focus-visible:ring-ring rounded text-left font-medium wrap-anywhere outline-none focus-visible:ring-2"
                onClick={() => setDraft(display_name ?? '')}
              >
                {update.isPending ? (update.variables.display_name ?? model_id) : name}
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
            <ModelBadges model={model} explain />
            {context_length && (
              <span className="text-muted-foreground text-xs">{compact.format(context_length)} ctx</span>
            )}
          </div>
          <code className="text-muted-foreground font-mono text-xs wrap-anywhere">{model_id}</code>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-destructive"
          aria-label={`Delete ${name}`}
          disabled={remove.isPending}
          onClick={() => setConfirming(true)}
        >
          <Trash2 />
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${name}?`}
        description="It will be removed from the chat model picker."
        confirmLabel="Delete"
        onConfirm={() => remove.mutate(id)}
      />
    </motion.li>
  );
}
