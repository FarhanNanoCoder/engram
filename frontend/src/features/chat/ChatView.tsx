import { Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useChat } from '@/hooks/useChat';
import { useContextPanelOpen } from '@/hooks/useContextPanelOpen';
import { useConversation } from '@/hooks/useConversation';
import { useModelSelection } from '@/hooks/useModelSelection';
import type { ChatRequest } from '@/types/api';
import { ChatComposer } from './ChatComposer';
import { ContextSidebar } from './context/ContextSidebar';
import { ContextToggle } from './context/ContextToggle';
import { MessageList } from './MessageList';
import { ModelPicker } from './ModelPicker';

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
    <section className="flex min-h-0 min-w-0 flex-col" aria-label="Chat">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-2">
        <h1 className="truncate text-sm font-semibold">{conversation.data?.title ?? 'New chat'}</h1>
        <ContextToggle open={panelOpen} controls="context-panel" onToggle={togglePanel} />
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto p-4">
            {conversation.isLoading && (
              <div className="mx-auto flex max-w-3xl flex-col gap-4" role="status" aria-label="Loading conversation">
                <Skeleton className="h-10 w-1/2 self-end" />
                <Skeleton className="h-40" />
              </div>
            )}
            <ErrorBanner error={conversation.error} />
            {!conversationId && !pendingMessage && (
              <EmptyState title="Ask Engram" icon={Sparkles}>
                Answers are grounded in your indexed documents and repositories, with citations.
              </EmptyState>
            )}
            <MessageList messages={messages} pendingMessage={pendingMessage} pendingModel={chat.variables?.model} />
          </div>
          <div className="flex flex-col gap-2 px-4 pt-2 pb-4">
            <ErrorBanner error={chat.error}>
              <Button
                variant="outline"
                size="sm"
                disabled={models.blocked}
                onClick={() => chat.variables && send(chat.variables)}
              >
                Retry
              </Button>
            </ErrorBanner>
            <ModelPicker {...models} />
            <ChatComposer
              disabled={chat.isPending || models.blocked}
              onSend={(message, repository_id) => send({ conversation_id: conversationId, message, repository_id })}
            />
          </div>
        </div>
        <ContextSidebar
          id="context-panel"
          open={panelOpen}
          onClose={togglePanel}
          messages={messages}
          contextLength={
            models.current?.provider.models.find((model) => model.id === models.current?.model)?.context_length ??
            null
          }
        />
      </div>
    </section>
  );
}
