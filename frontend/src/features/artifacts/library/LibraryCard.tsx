import { Link } from 'react-router-dom';
import type { ArtifactSummary } from '@/api/artifacts';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { artifactIcon, artifactLabel } from '../meta';
import { formatBytes } from './filters';
import { Thumbnail } from './Thumbnail';

export function LibraryCard({ artifact, grid }: { artifact: ArtifactSummary; grid: boolean }) {
  const { id, title, type, language, version, size_bytes, updated_at, conversation_title } = artifact;
  const Icon = artifactIcon(type);

  return (
    <li className="min-w-0">
      <Link
        to={`/artifacts/${id}`}
        className={cn(
          'bg-card hover:border-primary/60 focus-visible:ring-ring flex h-full overflow-hidden rounded-xl border transition-colors outline-none focus-visible:ring-2',
          grid ? 'flex-col' : 'items-center gap-3 px-3 py-2.5',
        )}
      >
        {grid ? (
          <Thumbnail artifact={artifact} />
        ) : (
          <span className="bg-primary/10 text-link flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Icon className="size-4.5" aria-hidden="true" />
          </span>
        )}
        <span className={cn('min-w-0 flex-1 leading-5', grid && 'p-3')}>
          <span className="block truncate font-semibold">{title}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {conversation_title ?? 'Untitled chat'}
          </span>
          <span className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-xs">
            <span className="text-link flex items-center gap-1 font-semibold">
              <Icon className="size-3.5" aria-hidden="true" />
              {artifactLabel(type, language)}
            </span>
            <span>v{version}</span>
            <span>{formatBytes(size_bytes)}</span>
            <span>{formatRelative(updated_at)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}
