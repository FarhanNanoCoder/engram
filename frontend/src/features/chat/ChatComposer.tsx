import { ArrowUp, Square } from 'lucide-react';
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { OptionSelect } from '@/components/OptionSelect';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDocuments } from '@/hooks/useDocuments';
import { cn } from '@/lib/utils';
import { drafts } from './drafts';

const MAX_LENGTH = 4000;
const COUNTER_FROM = 3600;

interface Props {
  draftKey: string;
  disabled: boolean;
  streaming: boolean;
  repositoryId: string;
  onRepositoryChange: (repositoryId: string) => void;
  onStop: () => void;
  onSend: (message: string) => void;
}

export function ChatComposer({ draftKey, disabled, streaming, repositoryId, onRepositoryChange, onStop, onSend }: Props) {
  const [message, setDraft] = useState(() => drafts.get(draftKey) ?? '');
  const { data: documents = [] } = useDocuments();
  const repositories = documents.filter((doc) => doc.source_type === 'github');

  const length = message.trim().length;
  const tooLong = length > MAX_LENGTH;

  useEffect(() => {
    if (!streaming) return;
    const stopOnEscape = (event: globalThis.KeyboardEvent) => {
      // Dialogs, menus and sheets claim their own Escape first.
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) onStop();
    };
    window.addEventListener('keydown', stopOnEscape);
    return () => window.removeEventListener('keydown', stopOnEscape);
  }, [streaming, onStop]);

  function setMessage(next: string) {
    drafts.set(draftKey, next);
    setDraft(next);
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = message.trim();
    if (!text || disabled || streaming || tooLong) return;
    onSend(text);
    setMessage('');
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form className="mx-auto flex w-full max-w-3xl flex-col gap-2" onSubmit={submit}>
      {repositories.length > 0 && (
        <div className="*:flex-row *:items-center *:gap-2">
          <OptionSelect
            label="Repository scope"
            value={repositoryId}
            onChange={onRepositoryChange}
            options={[
              { value: '', label: 'All knowledge' },
              ...repositories.map((repo) => ({ value: repo.id, label: repo.name })),
            ]}
          />
        </div>
      )}
      <div className="bg-card focus-within:border-ring focus-within:ring-ring/40 flex items-end gap-2 rounded-xl border p-2 shadow-sm transition-shadow focus-within:ring-[3px]">
        <Textarea
          className="max-h-48 min-h-14 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          aria-label="Message"
          placeholder="Ask about your docs and code. Shift+Enter for a new line."
          rows={2}
          aria-invalid={tooLong}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        {streaming ? (
          // Distinct keys: reusing the node would turn a click on Stop into a form submit.
          <Button key="stop" type="button" size="icon" aria-label="Stop" title="Stop (Esc)" onClick={onStop}>
            <Square className="fill-current" />
          </Button>
        ) : (
          <Button key="send" type="submit" size="icon" aria-label="Send" disabled={disabled || !length || tooLong}>
            <ArrowUp />
          </Button>
        )}
      </div>
      {length >= COUNTER_FROM && (
        <p className={cn('text-muted-foreground text-right text-xs tabular-nums', tooLong && 'text-destructive')} role="status">
          {tooLong && `Message is too long. Shorten it to ${MAX_LENGTH} characters to send. `}
          {length} / {MAX_LENGTH}
        </p>
      )}
    </form>
  );
}
