import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { DOCKED_QUERY } from '@/hooks/usePanel';
import type { MessageOut } from '@/types/api';
import { ContextPanel } from './ContextPanel';

interface Props {
  id: string;
  open: boolean;
  onClose: () => void;
  messages: Pick<MessageOut, 'role' | 'meta'>[];
  contextLength: number | null;
  conversationId?: string;
}

export function ContextSidebar({ id, open, onClose, ...panel }: Props) {
  const docked = useMediaQuery(DOCKED_QUERY);
  const reduced = useReducedMotion();

  if (!docked) {
    return (
      <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
        <SheetContent id={id} className="w-80 gap-0 overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Context</SheetTitle>
            <SheetDescription className="sr-only">Context window usage for this conversation</SheetDescription>
          </SheetHeader>
          <ContextPanel {...panel} />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          id={id}
          aria-label="Context"
          className="bg-sidebar shrink-0 overflow-hidden border-l"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 300, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.2 }}
        >
          <div className="h-full w-[300px] overflow-y-auto pt-4">
            <ContextPanel {...panel} />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
