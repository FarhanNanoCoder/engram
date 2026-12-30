import { Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { useConversations } from '@/hooks/useConversations';
import { ConversationItem } from './ConversationItem';

export function ConversationList() {
  const { data = [], error } = useConversations();

  return (
    <nav
      className="bg-sidebar flex max-h-36 min-h-0 flex-col gap-2 overflow-y-auto border-b p-3 md:max-h-none md:border-r md:border-b-0"
      aria-label="Conversations"
    >
      <Button asChild variant="outline" className="shrink-0">
        <Link to="/">
          <Plus />
          New chat
        </Link>
      </Button>
      <Separator className="my-1" />
      <ErrorBanner error={error} />
      <ul className="flex flex-col gap-0.5">
        <AnimatePresence initial={false}>
          {data.map((conversation) => (
            <motion.li
              key={conversation.id}
              layout
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
            >
              <ConversationItem conversation={conversation} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </nav>
  );
}
