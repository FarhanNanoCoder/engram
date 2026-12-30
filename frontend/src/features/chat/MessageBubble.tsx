import { motion } from 'motion/react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import type { MessageOut, TraceItem } from '@/types/api';
import { AnswerMarkdown } from './AnswerMarkdown';
import { ChatMetaBar } from './ChatMetaBar';
import { SourceList } from './SourceList';
import { ThinkingIndicator } from './ThinkingIndicator';
import { TraceTimeline } from './trace/TraceTimeline';

const ENTER = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 } };

interface Props {
  message: Pick<MessageOut, 'role' | 'content' | 'meta'>;
  /** Set while this answer is still streaming: the label shown until the first event arrives. */
  waiting?: string;
}

export function MessageBubble({ message, waiting }: Props) {
  const [citation, setCitation] = useState<{ index: number; nonce: number } | null>(null);

  if (message.role === 'user') {
    return (
      <motion.article
        {...ENTER}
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
  const live = waiting !== undefined;

  return (
    <motion.article {...ENTER} className="bg-card/80 flex scroll-mt-4 flex-col gap-3 rounded-2xl rounded-bl-sm border p-4 shadow-sm">
      <TraceTimeline trace={trace} live={live} />
      {live && !trace.length && !message.content && <ThinkingIndicator label={waiting} />}
      {/* The server's placeholder for an empty stopped answer; the badge already says it. */}
      {message.content && !(stopped && message.content === '_(stopped)_') && (
        <AnswerMarkdown
          content={message.content}
          citationIndexes={sources.map((source) => source.index)}
          onCite={(index) => setCitation((last) => ({ index, nonce: (last?.nonce ?? 0) + 1 }))}
        />
      )}
      {stopped && (
        <Badge variant="outline" className="text-warning self-start">
          Stopped
        </Badge>
      )}
      <SourceList sources={sources} citation={citation} />
      {metadata && <ChatMetaBar metadata={metadata} stopped={stopped} />}
    </motion.article>
  );
}
