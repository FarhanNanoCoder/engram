import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'engram.mcp-panel-open';
const listeners = new Set<() => void>();

const read = () => localStorage.getItem(STORAGE_KEY) === 'true';

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setOpen(open: boolean) {
  localStorage.setItem(STORAGE_KEY, String(open));
  listeners.forEach((listener) => listener());
}

const toggle = () => setOpen(!read());
const close = () => setOpen(false);

export function useMcpPanelOpen() {
  return { open: useSyncExternalStore(subscribe, read), toggle, close };
}
