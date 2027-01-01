import { Download, MessageSquare, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/features/chat/markdown/CopyButton';
import { useDeleteArtifact } from '@/hooks/useDeleteArtifact';
import type { ArtifactDetail } from '@/types/api';
import { downloadName } from '../render/documents';

export function ViewerActions({ artifact }: { artifact: ArtifactDetail }) {
  const { id, title, type, language, content, version, versions, conversation_id } = artifact;
  const messageId = versions.find((item) => item.version === version)?.message_id ?? artifact.message_id;
  const remove = useDeleteArtifact();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);

  function download() {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: downloadName(title, type, language) }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      <CopyButton code={content} />
      <Button variant="ghost" size="icon-sm" aria-label="Download" title="Download" onClick={download}>
        <Download />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-destructive"
        aria-label="Delete"
        title="Delete"
        disabled={remove.isPending}
        onClick={() => setConfirming(true)}
      >
        <Trash2 />
      </Button>
      {conversation_id && (
        <Button asChild variant="outline" size="sm">
          <Link to={`/chat/${conversation_id}`} state={{ revealMessageId: messageId }}>
            <MessageSquare />
            Open in chat
          </Link>
        </Button>
      )}
      <ConfirmDialog
        open={confirming}
        title={`Delete ${title}?`}
        description="All of its versions are removed. This cannot be undone."
        confirmLabel="Delete"
        onOpenChange={setConfirming}
        onConfirm={() =>
          // Not mutate callbacks: those are dropped if the viewer unmounts first.
          void remove.mutateAsync(id).then(
            () => {
              toast.success(`Deleted ${title}`);
              navigate('/artifacts', { replace: true });
            },
            (error: Error) => toast.error(error.message),
          )
        }
      />
    </div>
  );
}
