import { useParams } from 'react-router-dom';
import { ChatView } from '@/features/chat/ChatView';
import { ConversationList } from '@/features/chat/ConversationList';

export function ChatPage() {
  const { conversationId } = useParams();
  return (
    <div className="grid h-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
      <ConversationList activeId={conversationId} />
      <ChatView key={conversationId ?? 'new'} conversationId={conversationId} />
    </div>
  );
}
