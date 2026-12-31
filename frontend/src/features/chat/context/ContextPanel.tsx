import type { MessageOut } from '@/types/api';
import { ContextBar } from './ContextBar';
import { ContextLegend } from './ContextLegend';
import { formatPercent, formatTokens } from './contextStats';
import { MemoryStatus } from './MemoryStatus';
import { PanelSection } from './PanelSection';
import { ThreadTotals } from './ThreadTotals';

interface Props {
  messages: Pick<MessageOut, 'role' | 'meta'>[];
  contextLength: number | null;
  conversationId?: string;
}

export function ContextPanel({ messages, contextLength, conversationId }: Props) {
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
    <div className="flex flex-col gap-6 px-4 pb-6 text-sm wrap-anywhere">
      <PanelSection title="Context window">
        <p className="text-lg font-semibold tabular-nums">{headline}</p>
        <ContextBar usage={usage} />
        {!latest && contextLength && <p className="text-muted-foreground text-xs">No turns yet</p>}
      </PanelSection>
      {usage && (
        <PanelSection>
          <ContextLegend usage={usage} />
          <p className="text-muted-foreground text-xs">Estimated (tiktoken)</p>
        </PanelSection>
      )}
      {(usage || conversationId) && (
        <PanelSection title="Memory">
          {usage && (
            <>
              <p>
                History in context: {usage.history_messages_included} of {usage.history_messages_total} messages
              </p>
              {usage.history_messages_included < usage.history_messages_total && (
                <p className="text-muted-foreground text-xs">
                  Older messages fall outside the memory window of {usage.memory_window} messages.
                </p>
              )}
            </>
          )}
          <MemoryStatus conversationId={conversationId} usage={usage} />
        </PanelSection>
      )}
      {metadata && (
        <PanelSection title="Latest turn">
          <p>
            {metadata.model}
            {metadata.provider && ` · ${metadata.provider}`}
          </p>
          <p className="text-muted-foreground text-xs">
            {metadata.retrieval_count} chunks retrieved · {latest?.meta?.sources?.length ?? 0} sources
          </p>
        </PanelSection>
      )}
      {latest && (
        <PanelSection title="Thread totals">
          <ThreadTotals messages={messages} />
        </PanelSection>
      )}
    </div>
  );
}
