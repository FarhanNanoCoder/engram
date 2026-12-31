import { toast } from 'sonner';

export function revealMessage(messageId: string) {
  const message = document.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`);
  if (!message) return void toast('That message is not loaded in this chat.');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  message.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  message.animate(
    [
      { outline: '3px solid var(--ctx-memory)', outlineOffset: '3px' },
      { outline: '3px solid var(--ctx-memory)', outlineOffset: '3px', offset: 0.7 },
      { outline: '3px solid transparent', outlineOffset: '3px' },
    ],
    { duration: 2200 },
  );
}
