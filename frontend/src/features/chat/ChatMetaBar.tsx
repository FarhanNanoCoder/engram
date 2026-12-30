import { formatDuration } from '../../lib/format';
import type { ChatMetadata } from '../../types/api';
import styles from './ChatMetaBar.module.css';

export function ChatMetaBar({ metadata }: { metadata: ChatMetadata }) {
  return (
    <ul className={styles.bar} aria-label="Response metadata">
      {metadata.provider && <li>{metadata.provider}</li>}
      <li>{metadata.model}</li>
      <li>{formatDuration(metadata.latency_ms)}</li>
      <li>
        {metadata.prompt_tokens} in / {metadata.completion_tokens} out tokens
      </li>
      <li>{metadata.retrieval_count} chunks retrieved</li>
    </ul>
  );
}
