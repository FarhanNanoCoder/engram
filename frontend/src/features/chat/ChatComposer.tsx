import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button } from '../../components/ui/Button/Button';
import { Select } from '../../components/ui/Field/Select';
import { useDocuments } from '../../hooks/useDocuments';
import styles from './ChatComposer.module.css';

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
    <form className={styles.composer} onSubmit={submit}>
      {repositories.length > 0 && (
        <Select
          label="Repository scope"
          value={repositoryId}
          onChange={(event) => setRepositoryId(event.target.value)}
          options={[
            { value: '', label: 'All knowledge' },
            ...repositories.map((repo) => ({ value: repo.id, label: repo.name })),
          ]}
        />
      )}
      <div className={styles.inputRow}>
        <textarea
          className={styles.textarea}
          aria-label="Message"
          placeholder="Ask about your docs and code. Shift+Enter for a new line."
          rows={3}
          maxLength={4000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <Button type="submit" variant="primary" disabled={disabled || !message.trim()}>
          Send
        </Button>
      </div>
    </form>
  );
}
