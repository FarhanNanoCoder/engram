import { useSyncExternalStore } from 'react';
import { usePanel } from '@/hooks/usePanel';
import type { CodeSnippet } from './codeInfo';

let selected: CodeSnippet | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The one block shown in the detail panel; null while the panel is closed. */
export function useCodePanel() {
  const panel = usePanel('code');
  const snippet = useSyncExternalStore(subscribe, () => selected);

  return {
    snippet: panel.open ? snippet : null,
    open(next: CodeSnippet) {
      selected = next;
      listeners.forEach((listener) => listener());
      panel.show();
    },
    close: panel.close,
  };
}
