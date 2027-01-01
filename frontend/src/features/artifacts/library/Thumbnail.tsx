import { useEffect, useRef, useState } from 'react';
import type { ArtifactSummary } from '@/api/artifacts';
import { useArtifact } from '@/hooks/useArtifact';
import { artifactIcon } from '../meta';
import { ArtifactRenderer } from '../render/ArtifactRenderer';

const DRAWABLE = new Set(['html', 'svg', 'mermaid']);
const MAX_BYTES = 200_000;

export function Thumbnail({ artifact }: { artifact: ArtifactSummary }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const live = DRAWABLE.has(artifact.type) && artifact.size_bytes <= MAX_BYTES;
  const Icon = artifactIcon(artifact.type);

  // Off-screen previews are unmounted, so their scripts stop running.
  useEffect(() => {
    if (!live || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry!.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [live]);

  return (
    <div ref={ref} className="bg-muted relative h-36 shrink-0 overflow-hidden border-b" aria-hidden="true">
      <Icon className="text-link/50 absolute inset-0 m-auto size-10" />
      {live && visible && <Preview artifact={artifact} />}
    </div>
  );
}

function Preview({ artifact: { id, version } }: { artifact: ArtifactSummary }) {
  const { data } = useArtifact(id, version);
  if (!data) return null;
  return (
    <div inert className="bg-card pointer-events-none absolute top-0 left-0 h-[400%] w-[400%] origin-top-left scale-25">
      <ArtifactRenderer artifact={data} mode="preview" />
    </div>
  );
}
