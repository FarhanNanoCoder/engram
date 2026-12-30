import { useState } from 'react';
import type { MessageOut } from '../../types/api';
import { AnswerMarkdown } from './AnswerMarkdown';
import { ChatMetaBar } from './ChatMetaBar';
import { SourceList } from './SourceList';
import { ToolTrace } from './ToolTrace';
import styles from './MessageBubble.module.css';

export function MessageBubble({ message }: { message: Pick<MessageOut, 'role' | 'content' | 'meta'> }) {
  const [activeSource, setActiveSource] = useState<number | null>(null);

  if (message.role === 'user') {
    return <article className={styles.user}>{message.content}</article>;
  }

  const { sources = [], tool_executions = [], metadata } = message.meta ?? {};

  return (
    <article className={styles.assistant}>
      <AnswerMarkdown
        content={message.content}
        citationIndexes={sources.map((source) => source.index)}
        onCite={setActiveSource}
      />
      <SourceList sources={sources} activeIndex={activeSource} />
      <ToolTrace executions={tool_executions} />
      {metadata && <ChatMetaBar metadata={metadata} />}
    </article>
  );
}
