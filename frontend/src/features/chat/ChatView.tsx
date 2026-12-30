import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button/Button';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import { useChat } from '../../hooks/useChat';
import { useContextPanelOpen } from '../../hooks/useContextPanelOpen';
import { useConversation } from '../../hooks/useConversation';
import { useModelSelection } from '../../hooks/useModelSelection';
import type { ChatRequest } from '../../types/api';
import { ChatComposer } from './ChatComposer';
import { ContextPanel } from './context/ContextPanel';
import { ContextToggle } from './context/ContextToggle';
import { MessageList } from './MessageList';
import { ModelPicker } from './ModelPicker';
import styles from './ChatView.module.css';

export function ChatView({ conversationId }: { conversationId?: string }) {
  const conversation = useConversation(conversationId);
  const chat = useChat();
  const models = useModelSelection();
  const navigate = useNavigate();
  const [panelOpen, togglePanel] = useContextPanelOpen();
  const messages = conversation.data?.messages ?? [];
  const pendingMessage = chat.isPending ? chat.variables.message : null;

  function send(payload: ChatRequest) {
    chat.mutate({ ...payload, ...models.selection }, {
      onSuccess: (response) => {
        if (!conversationId) navigate(`/chat/${response.conversation_id}`);
      },
    });
  }

  return (
    <section className={styles.view} aria-label="Chat">
      <header className={styles.header}>
        <ContextToggle open={panelOpen} controls="context-panel" onToggle={togglePanel} />
      </header>
      <div className={styles.body}>
        <div className={styles.main}>
          <div className={styles.scroll}>
            {conversation.isLoading && <Spinner label="Loading conversation" />}
            <ErrorBanner error={conversation.error} />
            {!conversationId && !pendingMessage && (
              <EmptyState title="Ask Engram">
                Answers are grounded in your indexed documents and repositories, with citations.
              </EmptyState>
            )}
            <MessageList
              messages={messages}
              pendingMessage={pendingMessage}
              pendingModel={chat.variables?.model}
            />
          </div>
          <div className={styles.footer}>
            <ErrorBanner error={chat.error}>
              <Button disabled={models.blocked} onClick={() => chat.variables && send(chat.variables)}>
                Retry
              </Button>
            </ErrorBanner>
            <ModelPicker {...models} />
            <ChatComposer
              disabled={chat.isPending || models.blocked}
              onSend={(message, repository_id) =>
                send({ conversation_id: conversationId, message, repository_id })
              }
            />
          </div>
        </div>
        <ContextPanel
          id="context-panel"
          hidden={!panelOpen}
          messages={messages}
          contextLength={
            models.current?.provider.models.find((model) => model.id === models.current?.model)
              ?.context_length ?? null
          }
        />
      </div>
    </section>
  );
}
