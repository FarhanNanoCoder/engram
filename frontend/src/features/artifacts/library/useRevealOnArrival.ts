import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { revealMessage } from '@/features/chat/memory/revealMessage';

/** Scrolls to the message named in the navigation state, once the thread has rendered it. */
export function useRevealOnArrival() {
  const { state } = useLocation();
  const id = (state as { revealMessageId?: string } | null)?.revealMessageId;

  useEffect(() => {
    if (!id) return;
    let tries = 25;
    const timer = setInterval(() => {
      if (!document.querySelector(`[data-message-id="${CSS.escape(id)}"]`) && --tries > 0) return;
      clearInterval(timer);
      revealMessage(id);
    }, 200);
    return () => clearInterval(timer);
  }, [id]);
}
