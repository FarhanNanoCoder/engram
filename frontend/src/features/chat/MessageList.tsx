import { useEffect, useRef } from 'react';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import type { MessageOut } from '../../types/api';
import { MessageBubble } from './MessageBubble';
import styles from './MessageList.module.css';

interface Props {
  messages: MessageOut[];
  pendingMessage: string | null;
}

export function MessageList({ messages, pendingMessage }: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, pendingMessage]);

  return (
    <div className={styles.list} role="log" aria-live="polite" aria-relevant="additions">
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      {pendingMessage && (
        <>
          <MessageBubble message={{ role: 'user', content: pendingMessage, meta: null }} />
          <Spinner label="Engram is thinking" />
        </>
      )}
      <div ref={endRef} />
    </div>
  );
}
