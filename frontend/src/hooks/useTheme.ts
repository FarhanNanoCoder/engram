import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const read = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function toggle() {
  const next = read() === 'dark' ? 'light' : 'dark';
  document.documentElement.classList.toggle('dark', next === 'dark');
  localStorage.setItem('engram.theme', next);
  listeners.forEach((listener) => listener());
}

export function useTheme() {
  return { theme: useSyncExternalStore(subscribe, read), toggle };
}
