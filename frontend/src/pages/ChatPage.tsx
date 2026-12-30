import { useParams } from 'react-router-dom';
import { ChatView } from '../features/chat/ChatView';
import { ConversationList } from '../features/chat/ConversationList';
import styles from './ChatPage.module.css';

export function ChatPage() {
  const { conversationId } = useParams();
  return (
    <div className={styles.page}>
      <ConversationList activeId={conversationId} />
      <ChatView key={conversationId ?? 'new'} conversationId={conversationId} />
    </div>
  );
}
