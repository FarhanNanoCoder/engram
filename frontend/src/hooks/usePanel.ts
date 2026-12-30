import { useSyncExternalStore } from 'react';

// 'code' is the block detail view: it replaces the others and is never persisted.
type Panel = 'context' | 'mcp' | 'code';

// 1400 = nav 256 + conversations 240 + chat 560 + widest panel 340; 1700 fits both panels.
export const DOCKED_QUERY = '(min-width: 1400px)';
const BOTH_QUERY = '(min-width: 1700px)';

const docked = window.matchMedia(DOCKED_QUERY);
const both = window.matchMedia(BOTH_QUERY);
const listeners = new Set<() => void>();
const storageKey = (panel: Panel) => `engram.${panel}-panel-open`;
const stored = (panel: Panel) => docked.matches && localStorage.getItem(storageKey(panel)) === 'true';

function restore(code = false): Record<Panel, boolean> {
  const mcp = !code && stored('mcp');
  return { code, mcp, context: !code && stored('context') && (both.matches || !mcp) };
}

let state = restore();

function publish(next: Record<Panel, boolean>) {
  state = next;
  listeners.forEach((listener) => listener());
}

docked.addEventListener('change', () => publish(restore(state.code)));
both.addEventListener('change', () => publish(restore(state.code)));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setOpen(panel: Panel, open: boolean) {
  const next = { ...state, [panel]: open };
  if (open && panel === 'code') next.context = next.mcp = false;
  else if (open) {
    next.code = false;
    if (!both.matches) next[panel === 'mcp' ? 'context' : 'mcp'] = false;
  }
  if (docked.matches && panel !== 'code') {
    localStorage.setItem(storageKey('context'), String(next.context));
    localStorage.setItem(storageKey('mcp'), String(next.mcp));
  }
  publish(next);
}

const actions = {
  context: { toggle: () => setOpen('context', !state.context), close: () => setOpen('context', false) },
  mcp: { toggle: () => setOpen('mcp', !state.mcp), close: () => setOpen('mcp', false) },
  code: { show: () => setOpen('code', true), close: () => setOpen('code', false) },
};

export function usePanel<P extends Panel>(panel: P) {
  return { open: useSyncExternalStore(subscribe, () => state[panel]), ...actions[panel] };
}
