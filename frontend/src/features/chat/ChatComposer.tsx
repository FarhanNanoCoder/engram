import { ArrowUp } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { OptionSelect } from '@/components/OptionSelect';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDocuments } from '@/hooks/useDocuments';

interface Props {
  disabled: boolean;
  onSend: (message: string, repositoryId?: string) => void;
}

export function ChatComposer({ disabled, onSend }: Props) {
  const [message, setMessage] = useState('');
  const [repositoryId, setRepositoryId] = useState('');
  const { data: documents = [] } = useDocuments();
  const repositories = documents.filter((doc) => doc.source_type === 'github');

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = message.trim();
    if (!text || disabled) return;
    onSend(text, repositoryId || undefined);
    setMessage('');
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form className="mx-auto flex w-full max-w-3xl flex-col gap-2" onSubmit={submit}>
      {repositories.length > 0 && (
        <OptionSelect
          label="Repository scope"
          value={repositoryId}
          onChange={setRepositoryId}
          options={[
            { value: '', label: 'All knowledge' },
            ...repositories.map((repo) => ({ value: repo.id, label: repo.name })),
          ]}
        />
      )}
      <div className="bg-card focus-within:border-ring focus-within:ring-ring/40 flex items-end gap-2 rounded-xl border p-2 shadow-lg transition-shadow focus-within:ring-[3px]">
        <Textarea
          className="max-h-48 min-h-14 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          aria-label="Message"
          placeholder="Ask about your docs and code. Shift+Enter for a new line."
          rows={2}
          maxLength={4000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <Button type="submit" size="icon" aria-label="Send" disabled={disabled || !message.trim()}>
          <ArrowUp />
        </Button>
      </div>
    </form>
  );
}
