import { useParams } from 'react-router-dom';
import { useRevealOnArrival } from '@/features/artifacts/library/useRevealOnArrival';
import { ChatView } from '@/features/chat/ChatView';
import { ConversationList } from '@/features/chat/ConversationList';

export function ChatPage() {
  const { conversationId } = useParams();
  useRevealOnArrival();
  return (
    <div className="grid h-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
      <ConversationList />
      <ChatView key={conversationId ?? 'new'} conversationId={conversationId} />
    </div>
  );
}
