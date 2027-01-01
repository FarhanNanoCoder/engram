import { useSyncExternalStore } from 'react';
import { usePanel } from '@/hooks/usePanel';
import type { CodeSnippet } from './codeInfo';

export interface ArtifactSelection {
  id: string;
  version: number;
}

type Selection = { snippet: CodeSnippet; artifact?: never } | { artifact: ArtifactSelection; snippet?: never };

let selected: Selection | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The one block or artifact shown in the detail panel; both null while it is closed. */
export function useCodePanel() {
  const panel = usePanel('code');
  const current = useSyncExternalStore(subscribe, () => selected);
  const shown = panel.open ? current : null;

  function select(next: Selection) {
    selected = next;
    listeners.forEach((listener) => listener());
    panel.show();
  }

  return {
    snippet: shown?.snippet ?? null,
    artifact: shown?.artifact ?? null,
    open: (snippet: CodeSnippet) => select({ snippet }),
    openArtifact: (artifact: ArtifactSelection) => select({ artifact }),
    close: panel.close,
  };
}
