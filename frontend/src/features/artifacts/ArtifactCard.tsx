import { PanelRightOpen } from 'lucide-react';
import { useCodePanel } from '@/features/chat/markdown/codePanelStore';
import type { ArtifactRef } from '@/types/api';
import { artifactIcon, artifactLabel } from './meta';

export function ArtifactCard({ artifact }: { artifact: ArtifactRef }) {
  const { artifact_id: id, version, title, type, language, action } = artifact;
  const panel = useCodePanel();
  const Icon = artifactIcon(type);
  const active = panel.artifact?.id === id && panel.artifact.version === version;

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => panel.openArtifact({ id, version })}
      className="bg-card hover:border-primary/60 aria-pressed:border-primary focus-visible:ring-ring flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2"
    >
      <span className="bg-primary/10 text-link flex size-9 shrink-0 items-center justify-center rounded-lg">
        <Icon className="size-4.5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 leading-5">
        <span className="block truncate font-semibold">{title}</span>
        <span className="text-muted-foreground block text-xs">
          {artifactLabel(type, language)}
          {action === 'updated' && ` · v${version} · updated`}
        </span>
      </span>
      <span className="text-link flex shrink-0 items-center gap-1.5 text-xs font-semibold">
        <PanelRightOpen className="size-4" aria-hidden="true" />
        Open
      </span>
    </button>
  );
}
