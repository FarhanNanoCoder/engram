import { useEffect, useRef } from 'react';
import type { MessageOut } from '@/types/api';
import { MessageBubble } from './MessageBubble';
import { ThinkingIndicator } from './ThinkingIndicator';

interface Props {
  messages: MessageOut[];
  pendingMessage: string | null;
  pendingModel?: string;
}

export function MessageList({ messages, pendingMessage, pendingModel }: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const shown: Pick<MessageOut, 'role' | 'content' | 'meta'>[] = pendingMessage
    ? [...messages, { role: 'user', content: pendingMessage, meta: null }]
    : messages;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, pendingMessage]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4" role="log" aria-live="polite" aria-relevant="additions">
      {/* Messages are append-only; index keys keep the pending bubble from re-animating once saved. */}
      {shown.map((message, position) => (
        <MessageBubble key={position} message={message} />
      ))}
      {pendingMessage && (
        <ThinkingIndicator label={pendingModel ? `Thinking with ${pendingModel}…` : 'Engram is thinking'} />
      )}
      <div ref={endRef} />
    </div>
  );
}
