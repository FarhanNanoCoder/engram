import type { MessageOut } from '../../../types/api';
import { ContextBar } from './ContextBar';
import { ContextLegend } from './ContextLegend';
import { formatPercent, formatTokens } from './contextStats';
import { ThreadTotals } from './ThreadTotals';
import styles from './ContextPanel.module.css';

interface Props {
  id: string;
  hidden: boolean;
  messages: MessageOut[];
  contextLength: number | null;
}

export function ContextPanel({ id, hidden, messages, contextLength }: Props) {
  const latest = [...messages].reverse().find((message) => message.role === 'assistant');
  const metadata = latest?.meta?.metadata;
  const usage = metadata?.context;

  let headline = 'No context data for this turn';
  if (!latest) {
    headline = contextLength ? `0 / ${formatTokens(contextLength)}` : 'No turns yet';
  } else if (usage) {
    const { used_tokens: used, context_window: window } = usage;
    headline = window
      ? `${formatTokens(used)} / ${formatTokens(window)} · ${formatPercent(used, window)}`
      : `${formatTokens(used)} used`;
  }

  return (
    <aside id={id} className={styles.panel} hidden={hidden} aria-label="Context">
      <section>
        <h2>Context window</h2>
        <p className={styles.headline}>{headline}</p>
        <ContextBar usage={usage} />
        {!latest && contextLength && <p className={styles.note}>No turns yet</p>}
      </section>
      {usage && (
        <>
          <section>
            <ContextLegend usage={usage} />
            <p className={styles.note}>Estimated (tiktoken)</p>
          </section>
          <section>
            <h2>Memory</h2>
            <p>
              History in context: {usage.history_messages_included} of{' '}
              {usage.history_messages_total} messages
            </p>
            {usage.history_messages_included < usage.history_messages_total && (
              <p className={styles.note}>
                Older messages fall outside the memory window of {usage.memory_window} messages.
              </p>
            )}
          </section>
        </>
      )}
      {metadata && (
        <section>
          <h2>Latest turn</h2>
          <p>
            {metadata.model}
            {metadata.provider && ` · ${metadata.provider}`}
          </p>
          <p className={styles.note}>
            {metadata.retrieval_count} chunks retrieved · {latest?.meta?.sources?.length ?? 0}{' '}
            sources
          </p>
        </section>
      )}
      {latest && (
        <section>
          <h2>Thread totals</h2>
          <ThreadTotals messages={messages} />
        </section>
      )}
    </aside>
  );
}
