import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button/Button';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import { useChat } from '../../hooks/useChat';
import { useConversation } from '../../hooks/useConversation';
import type { ChatRequest } from '../../types/api';
import { ChatComposer } from './ChatComposer';
import { MessageList } from './MessageList';
import styles from './ChatView.module.css';

export function ChatView({ conversationId }: { conversationId?: string }) {
  const conversation = useConversation(conversationId);
  const chat = useChat();
  const navigate = useNavigate();
  const messages = conversation.data?.messages ?? [];
  const pendingMessage = chat.isPending ? chat.variables.message : null;

  function send(payload: ChatRequest) {
    chat.mutate(payload, {
      onSuccess: (response) => {
        if (!conversationId) navigate(`/chat/${response.conversation_id}`);
      },
    });
  }

  return (
    <section className={styles.view} aria-label="Chat">
      <div className={styles.scroll}>
        {conversation.isLoading && <Spinner label="Loading conversation" />}
        <ErrorBanner error={conversation.error} />
        {!conversationId && !pendingMessage && (
          <EmptyState title="Ask Engram">
            Answers are grounded in your indexed documents and repositories, with citations.
          </EmptyState>
        )}
        <MessageList messages={messages} pendingMessage={pendingMessage} />
      </div>
      <div className={styles.footer}>
        <ErrorBanner error={chat.error}>
          <Button onClick={() => chat.variables && send(chat.variables)}>Retry</Button>
        </ErrorBanner>
        <ChatComposer
          disabled={chat.isPending}
          onSend={(message, repository_id) =>
            send({ conversation_id: conversationId, message, repository_id })
          }
        />
      </div>
    </section>
  );
}
