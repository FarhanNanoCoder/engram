import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { useDeleteConversation } from '@/hooks/useDeleteConversation';
import { cn } from '@/lib/utils';
import type { ConversationOut } from '@/types/api';

export function ConversationItem({ conversation, active }: { conversation: ConversationOut; active: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteConversation();
  const navigate = useNavigate();
  const title = conversation.title ?? 'Untitled';

  function handleDelete() {
    // mutateAsync: the row unmounts on refetch, which would drop mutate() callbacks.
    remove
      .mutateAsync(conversation.id)
      .then(() => {
        toast.success('Conversation deleted');
        if (active) navigate('/');
      })
      .catch((error: Error) => toast.error(error.message));
  }

  return (
    <div className="group flex items-center gap-1">
      <NavLink
        to={`/chat/${conversation.id}`}
        className={({ isActive }) =>
          cn(
            'min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-sm transition-colors',
            isActive ? 'bg-primary/15 text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )
        }
      >
        {title}
      </NavLink>
      <Button
        variant="ghost"
        size="icon-xs"
        className="text-muted-foreground hover:text-destructive md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
        aria-label={`Delete ${title}`}
        onClick={() => setConfirming(true)}
      >
        <Trash2 />
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete conversation "${title}"?`}
        description="Its messages are removed permanently."
        confirmLabel="Delete"
        onConfirm={handleDelete}
      />
    </div>
  );
}
