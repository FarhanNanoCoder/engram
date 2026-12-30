import type { Source } from '@/types/api';
import { SourceCard } from './SourceCard';

export function SourceList({ sources, citation }: { sources: Source[]; citation: { index: number; nonce: number } | null }) {
  if (!sources.length) return null;
  return (
    <div>
      <h2 className="text-muted-foreground mb-2 text-xs font-medium tracking-wider uppercase">Sources</h2>
      <ul className="flex flex-col gap-2">
        {sources.map((source) => (
          <SourceCard key={source.index} source={source} activation={source.index === citation?.index ? citation.nonce : 0} />
        ))}
      </ul>
    </div>
  );
}
