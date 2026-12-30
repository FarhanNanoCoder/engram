import { useEffect, useRef } from 'react';
import type { MessageOut } from '@/types/api';
import { MessageBubble } from './MessageBubble';
import { ThinkingIndicator } from './ThinkingIndicator';

interface Props {
  messages: MessageOut[];
  pendingMessage: string | null;
  thinking: boolean;
  pendingModel?: string;
}

export function MessageList({ messages, pendingMessage, thinking, pendingModel }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const previous = useRef({ count: 0, thinking: false });
  const shown: Pick<MessageOut, 'role' | 'content' | 'meta'>[] = pendingMessage
    ? [...messages, { role: 'user', content: pendingMessage, meta: null }]
    : messages;

  useEffect(() => {
    const scroller = listRef.current?.parentElement;
    if (!scroller) return;
    const track = () => {
      stuck.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    };
    scroller.addEventListener('scroll', track, { passive: true });
    return () => scroller.removeEventListener('scroll', track);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    const { count, thinking: wasThinking } = previous.current;
    previous.current = { count: messages.length, thinking };
    if (!list) return;
    if (thinking && !wasThinking) {
      list.lastElementChild?.scrollIntoView({ block: 'end' });
    } else if (messages.length > count) {
      // Opening a longer thread lands at the bottom; a fresh answer is read from its start.
      if (count === 0 && messages.length > 2) list.lastElementChild?.scrollIntoView({ block: 'end' });
      else if (stuck.current) list.querySelectorAll(':scope > article')[messages.length - 1]?.scrollIntoView({ block: 'start' });
    }
  }, [messages.length, thinking]);

  return (
    <div ref={listRef} className="mx-auto flex w-full max-w-3xl flex-col gap-4" role="log" aria-live="polite" aria-relevant="additions">
      {/* Messages are append-only; index keys keep the pending bubble from re-animating once saved. */}
      {shown.map((message, position) => (
        <MessageBubble key={position} message={message} />
      ))}
      {thinking && (
        <ThinkingIndicator label={pendingModel ? `Thinking with ${pendingModel}…` : 'Engram is thinking'} />
      )}
    </div>
  );
}
