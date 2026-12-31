import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useChat } from '@/hooks/useChat';
import { useConversation } from '@/hooks/useConversation';
import { useModelSelection } from '@/hooks/useModelSelection';
import { usePanel } from '@/hooks/usePanel';
import { ApiError } from '@/api/client';
import type { ChatRequest } from '@/types/api';
import { ChatComposer } from './ChatComposer';
import { ChatSettingsPopover } from './ChatSettingsPopover';
import { ContextSidebar } from './context/ContextSidebar';
import { ContextToggle } from './context/ContextToggle';
import { CodePanel } from './markdown/CodePanel';
import { MessageList } from './MessageList';
import { turnMessages } from './stream/turnReducer';

export function ChatView({ conversationId }: { conversationId?: string }) {
  const conversation = useConversation(conversationId);
  const chat = useChat(conversationId);
  const models = useModelSelection();
  const panel = usePanel('context');
  const saved = conversation.data?.messages ?? [];
  const { turn, isStreaming } = chat;
  const [repositoryId, setRepositoryId] = useState('');
  const turnStreaming = turn?.status === 'streaming';
  const messages = turn ? [...saved.slice(0, turn.baseCount), ...turnMessages(turn)] : saved;
  // A bubble with nothing to show yet would be an empty box after a failed request.
  if (turn?.status === 'error' && !turn.answer && !turn.trace.length) messages.pop();
  const waiting = turnStreaming ? (turn.request.model ? `Thinking with ${turn.request.model}…` : 'Engram is thinking') : undefined;
  const failure = turn?.error ? new ApiError(turn.error.status, turn.error.detail) : null;

  function send(payload: ChatRequest) {
    chat.send({ ...payload, ...models.selection });
  }

  function retry(messageId: string) {
    chat.send({
      conversation_id: conversationId,
      retry_message_id: messageId,
      repository_id: repositoryId || undefined,
      ...models.selection,
    });
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-col" aria-label="Chat">
      <header className="flex items-center justify-between gap-3 h-14 shrink-0 border-b px-4">
        <h1 className="min-w-0 truncate text-sm font-semibold">{conversation.data?.title ?? 'New chat'}</h1>
        <div className="flex max-w-[75%] shrink-0 items-center gap-2">
          <ChatSettingsPopover models={models} repositoryId={repositoryId} onRepositoryChange={setRepositoryId} />
          <ContextToggle open={panel.open} controls="context-panel" onToggle={panel.toggle} />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto p-4">
            {conversation.isLoading && !turn && (
              <div className="mx-auto flex max-w-3xl flex-col gap-4" role="status" aria-label="Loading conversation">
                <Skeleton className="h-10 w-1/2 self-end" />
                <Skeleton className="h-40" />
              </div>
            )}
            <ErrorBanner error={turn ? null : conversation.error} />
            {!conversationId && !turn && (
              <EmptyState title="Ask Engram" icon={Sparkles}>
                Answers are grounded in your indexed documents and repositories, with citations.
              </EmptyState>
            )}
            <MessageList
              messages={messages}
              waiting={waiting}
              conversationId={conversationId}
              retryingId={chat.retryingId}
              retryDisabled={isStreaming || models.blocked}
              onRetry={retry}
            />
          </div>
          <div className="flex flex-col gap-2 px-4 pt-2 pb-4">
            <ErrorBanner error={failure}>
              <Button
                variant="outline"
                size="sm"
                disabled={models.blocked || isStreaming}
                onClick={() => turn && send({ ...turn.request, conversation_id: turn.conversationId })}
              >
                Retry
              </Button>
            </ErrorBanner>
            <ChatComposer
              draftKey={conversationId ?? 'new'}
              disabled={models.blocked}
              streaming={isStreaming}
              onStop={chat.stop}
              onSend={(message) =>
                send({ conversation_id: conversationId, message, repository_id: repositoryId || undefined })
              }
            />
          </div>
        </div>
        <ContextSidebar
          id="context-panel"
          open={panel.open}
          onClose={panel.close}
          conversationId={conversationId}
          // The answer still streaming has no usage yet; keep showing the last finished turn.
          messages={messages.filter((message) => message.role === 'user' || !turnStreaming || message.id !== 'pending-assistant')}
          contextLength={
            models.current?.provider.models.find((model) => model.id === models.current?.model)?.context_length ??
            null
          }
        />
        <CodePanel />
      </div>
    </section>
  );
}
