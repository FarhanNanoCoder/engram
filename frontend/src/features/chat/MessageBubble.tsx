import { motion } from 'motion/react';
import { useState } from 'react';
import type { MessageOut } from '@/types/api';
import { AnswerMarkdown } from './AnswerMarkdown';
import { ChatMetaBar } from './ChatMetaBar';
import { SourceList } from './SourceList';
import { ToolTrace } from './ToolTrace';

const ENTER = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 } };

export function MessageBubble({ message }: { message: Pick<MessageOut, 'role' | 'content' | 'meta'> }) {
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

  const { sources = [], tool_executions = [], metadata } = message.meta ?? {};

  return (
    <motion.article {...ENTER} className="bg-card/80 flex scroll-mt-4 flex-col gap-3 rounded-2xl rounded-bl-sm border p-4 shadow-sm">
      <AnswerMarkdown
        content={message.content}
        citationIndexes={sources.map((source) => source.index)}
        onCite={(index) => setCitation((last) => ({ index, nonce: (last?.nonce ?? 0) + 1 }))}
      />
      <SourceList sources={sources} citation={citation} />
      <ToolTrace executions={tool_executions} />
      {metadata && <ChatMetaBar metadata={metadata} />}
    </motion.article>
  );
}
