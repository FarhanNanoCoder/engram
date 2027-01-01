import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRenameArtifact } from '@/hooks/useRenameArtifact';

export function ArtifactTitle({ id, title }: { id: string; title: string }) {
  const rename = useRenameArtifact();
  const [draft, setDraft] = useState<string | null>(null);

  function save() {
    const next = draft?.trim();
    if (!next || next === title) return setDraft(null);
    rename.mutate(
      { id, title: next },
      { onSuccess: () => setDraft(null), onError: (error) => toast.error(error.message) },
    );
  }

  if (draft === null) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <h1 className="truncate text-lg font-semibold tracking-tight">{title}</h1>
        <Button variant="ghost" size="icon-sm" aria-label="Rename" title="Rename" onClick={() => setDraft(title)}>
          <Pencil />
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex min-w-0 items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onKeyDown={(event) => event.key === 'Escape' && setDraft(null)}
    >
      <Input autoFocus aria-label="Title" maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} />
      <Button type="submit" size="sm" disabled={!draft.trim() || rename.isPending}>
        Save
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
        Cancel
      </Button>
    </form>
  );
}
