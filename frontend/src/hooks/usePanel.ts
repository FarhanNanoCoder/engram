import { useSyncExternalStore } from 'react';

type Panel = 'context' | 'mcp';

// 1400 = nav 256 + conversations 240 + chat 560 + widest panel 340; 1700 fits both panels.
export const DOCKED_QUERY = '(min-width: 1400px)';
const BOTH_QUERY = '(min-width: 1700px)';

const docked = window.matchMedia(DOCKED_QUERY);
const both = window.matchMedia(BOTH_QUERY);
const listeners = new Set<() => void>();
const storageKey = (panel: Panel) => `engram.${panel}-panel-open`;
const stored = (panel: Panel) => docked.matches && localStorage.getItem(storageKey(panel)) === 'true';

function restore(): Record<Panel, boolean> {
  const mcp = stored('mcp');
  return { mcp, context: stored('context') && (both.matches || !mcp) };
}

let state = restore();

function publish(next: Record<Panel, boolean>) {
  state = next;
  listeners.forEach((listener) => listener());
}

docked.addEventListener('change', () => publish(restore()));
both.addEventListener('change', () => publish(restore()));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setOpen(panel: Panel, open: boolean) {
  const next = { ...state, [panel]: open };
  if (open && !both.matches) next[panel === 'mcp' ? 'context' : 'mcp'] = false;
  if (docked.matches) {
    localStorage.setItem(storageKey('context'), String(next.context));
    localStorage.setItem(storageKey('mcp'), String(next.mcp));
  }
  publish(next);
}

const actions = {
  context: { toggle: () => setOpen('context', !state.context), close: () => setOpen('context', false) },
  mcp: { toggle: () => setOpen('mcp', !state.mcp), close: () => setOpen('mcp', false) },
};

export function usePanel(panel: Panel) {
  return { open: useSyncExternalStore(subscribe, () => state[panel]), ...actions[panel] };
}
