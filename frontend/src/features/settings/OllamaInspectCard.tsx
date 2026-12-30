import { Badge } from '@/components/ui/badge';
import { formatContext, formatGigabytes } from '@/lib/format';
import type { OllamaModelInfo } from '@/types/api';
import { FitPill } from './FitPill';
import { InspectActions } from './InspectActions';

interface Props {
  modelId: string;
  info: OllamaModelInfo;
  onAdded: () => void;
}

const isEmbedding = ({ capabilities, family, name }: OllamaModelInfo) =>
  /embed/i.test(`${name} ${family ?? ''}`) || (!!capabilities && !capabilities.includes('completion'));

export function OllamaInspectCard({ modelId, info, onAdded }: Props) {
  if (!info.available && !info.installed) {
    return (
      <div className="bg-muted/40 flex flex-col gap-1 rounded-lg border p-4">
        <p className="font-medium">Not found in library</p>
        <p className="text-muted-foreground text-xs">
          Nothing called <code className="font-mono">{modelId}</code> exists on ollama.com. Check the name and tag.
        </p>
      </div>
    );
  }

  const facts = [
    ['Size', info.size_bytes && formatGigabytes(info.size_bytes)],
    ['Parameters', info.parameters],
    ['Quantization', info.quantization],
    ['Family', info.family],
    ['Context', info.context_length && formatContext(info.context_length)],
  ].filter(([, value]) => value);
  const embedding = isEmbedding(info);

  return (
    <div className="bg-muted/40 animate-in fade-in motion-reduce:animate-none flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <code className="font-mono font-medium wrap-anywhere">{modelId}</code>
        <Badge variant="secondary" className={info.installed ? 'bg-success/15 text-success' : undefined}>
          {info.installed ? 'Installed' : 'Not installed'}
        </Badge>
        {info.capabilities?.includes('tools') && <Badge variant="outline">Tools</Badge>}
        {info.capabilities?.includes('thinking') && <Badge variant="outline">Thinking</Badge>}
        {embedding && (
          <Badge variant="outline" className="border-warning/40 text-warning">
            Embedding
          </Badge>
        )}
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-2">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <FitPill fit={info.fit} reason={info.fit_reason} />
      {embedding ? (
        <p className="text-warning text-xs">This is an embedding model. It can't answer chat messages.</p>
      ) : (
        <InspectActions modelId={modelId} info={info} onAdded={onAdded} />
      )}
    </div>
  );
}
