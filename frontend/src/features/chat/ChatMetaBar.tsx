import { formatDuration } from '@/lib/format';
import type { ChatMetadata } from '@/types/api';

export function ChatMetaBar({ metadata, stopped }: { metadata: ChatMetadata; stopped?: boolean }) {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 font-mono text-[0.65rem]" aria-label="Response metadata">
      {metadata.provider && <li>{metadata.provider}</li>}
      <li>{metadata.model}</li>
      <li>{formatDuration(metadata.latency_ms)}</li>
      {/* Stopped turns are saved without token counts. */}
      {!stopped && (
        <li>
          {metadata.prompt_tokens} in / {metadata.completion_tokens} out tokens
        </li>
      )}
      <li>{metadata.retrieval_count} chunks retrieved</li>
    </ul>
  );
}
