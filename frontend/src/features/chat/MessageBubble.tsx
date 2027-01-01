import { motion } from 'motion/react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ArtifactCard } from '@/features/artifacts/ArtifactCard';
import type { MessageOut, TraceItem } from '@/types/api';
import { AnswerMarkdown } from './AnswerMarkdown';
import { ChatMetaBar } from './ChatMetaBar';
import { ResponseActions } from './ResponseActions';
import { RetryError } from './RetryError';
import { SourceList } from './SourceList';
import { assistantMessage } from './stream/turnReducer';
import { turnKey, useTurn } from './stream/turnStore';
import { ThinkingIndicator } from './ThinkingIndicator';
import { TraceTimeline } from './trace/TraceTimeline';

const ENTER = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 } };

interface Props {
  message: MessageOut;
  /** Set while this answer is still streaming: the label shown until the first event arrives. */
  waiting?: string;
  conversationId?: string;
  retryDisabled: boolean;
  onRetry: (messageId: string) => void;
}

export function MessageBubble({ message: saved, waiting, conversationId, retryDisabled, onRetry }: Props) {
  // A new object per click, so citing the same source twice scrolls to it twice.
  const [citation, setCitation] = useState<{ index: number } | null>(null);
  // Remounts the collapsibles on retry, so the new answer starts from their defaults.
  const [attempt, setAttempt] = useState(0);
  const retry = useTurn(turnKey(conversationId, saved.id));
  // A failed retry leaves the original on screen.
  const message = retry && retry.status !== 'error' ? assistantMessage(retry, saved.created_at) : saved;

  if (message.role === 'user') {
    return (
      <motion.article
        {...ENTER}
        data-message-id={saved.id}
        className="bg-primary text-primary-foreground max-w-[80%] self-end rounded-2xl rounded-br-sm px-4 py-2.5 text-sm wrap-anywhere whitespace-pre-wrap"
      >
        {message.content}
      </motion.article>
    );
  }

  const { sources = [], tool_executions = [], metadata, stopped } = message.meta ?? {};
  // Turns saved before traces existed only have their tool executions.
  const trace: TraceItem[] =
    message.meta?.trace ??
    tool_executions.map((execution, position) => ({
      ...execution,
      type: 'tool',
      id: String(position),
      status: execution.error ? 'failed' : 'completed',
      summary: null,
    }));
  const retrying = retry?.status === 'streaming';
  const live = waiting !== undefined || retrying;
  const pendingLabel = retry?.request.model ? `Thinking with ${retry.request.model}…` : (waiting ?? 'Engram is thinking');
  const cite = (index: number) => setCitation({ index });
  // Unsaved turns have no id the server could retry.
  const retriable = !live && conversationId !== undefined && !saved.id.startsWith('pending-');

  function handleRetry() {
    setCitation(null);
    setAttempt((count) => count + 1);
    onRetry(saved.id);
  }

  return (
    <motion.article {...ENTER} data-message-id={saved.id} className="bg-card flex scroll-mt-4 flex-col gap-3 rounded-2xl rounded-bl-sm border p-5">
      <TraceTimeline key={`trace-${attempt}`} trace={trace} live={live} />
      {live && !trace.length && !message.content && <ThinkingIndicator label={pendingLabel} />}
      {/* The server's placeholder for an empty stopped answer; the badge already says it. */}
      {message.content && !(stopped && message.content === '_(stopped)_') && (
        <AnswerMarkdown
          content={message.content}
          citationIndexes={sources.map((source) => source.index)}
          streaming={live}
          onCite={cite}
        />
      )}
      {message.meta?.artifacts?.map((artifact) => (
        <ArtifactCard key={`${artifact.artifact_id}-${artifact.version}`} artifact={artifact} />
      ))}
      {stopped && (
        <Badge variant="outline" className="text-warning self-start">
          Stopped
        </Badge>
      )}
      <SourceList key={`sources-${attempt}`} sources={sources} citation={citation} onCite={cite} onClose={() => setCitation(null)} />
      {retry?.status === 'error' && (
        <RetryError detail={retry.error?.detail} disabled={retryDisabled} onRetry={handleRetry} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {metadata && <ChatMetaBar metadata={metadata} stopped={stopped} />}
        {retriable && <ResponseActions content={saved.content} disabled={retryDisabled} onRetry={handleRetry} />}
      </div>
    </motion.article>
  );
}
