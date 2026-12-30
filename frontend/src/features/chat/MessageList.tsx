import { useEffect, useRef } from 'react';
import type { MessageOut } from '@/types/api';
import { MessageBubble } from './MessageBubble';

interface Props {
  messages: MessageOut[];
  /** Set while the last message is still streaming. */
  waiting?: string;
  conversationId?: string;
  retryingId?: string;
  retryDisabled: boolean;
  onRetry: (messageId: string) => void;
}

export function MessageList({ messages, waiting, conversationId, retryingId, retryDisabled, onRetry }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const count = useRef(0);
  const streaming = waiting !== undefined;
  // A retry higher up the thread must not drag the reader to the bottom.
  const growing = streaming || (retryingId !== undefined && retryingId === messages.at(-1)?.id);

  useEffect(() => {
    const list = listRef.current;
    const scroller = list?.parentElement;
    if (!list || !scroller) return;
    const track = () => {
      stuck.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
    };
    // Follows the growing answer unless the reader has scrolled away.
    const follow = new ResizeObserver(() => {
      if (stuck.current && list.dataset.streaming === 'true') scroller.scrollTop = scroller.scrollHeight;
    });
    scroller.addEventListener('scroll', track, { passive: true });
    follow.observe(list);
    return () => {
      scroller.removeEventListener('scroll', track);
      follow.disconnect();
    };
  }, []);

  // Opening a longer thread, or sending a message, lands at the bottom.
  useEffect(() => {
    const before = count.current;
    count.current = messages.length;
    if (!(before === 0 && messages.length > 2) && !streaming) return;
    stuck.current = true;
    listRef.current?.lastElementChild?.scrollIntoView({ block: 'end' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length === 0, streaming]);

  return (
    <div
      ref={listRef}
      className="mx-auto flex w-full max-w-3xl flex-col gap-4"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      aria-busy={growing}
      data-streaming={growing}
    >
      {/* Messages are append-only; index keys keep the streamed bubble mounted once saved. */}
      {messages.map((message, position) => (
        <MessageBubble
          key={position}
          message={message}
          waiting={position === messages.length - 1 ? waiting : undefined}
          conversationId={conversationId}
          retryDisabled={retryDisabled}
          onRetry={onRetry}
        />
      ))}
    </div>
  );
}
