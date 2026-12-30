import { useCallback, useState } from 'react';
import { clampPanelWidth, DEFAULT_WIDTH, maxPanelWidth } from './panelWidth';

const KEY = 'engram.code-panel-width';

/** The reader's preferred width, clamped to what currently fits beside the chat. */
export function usePanelWidth() {
  const [preferred, setPreferred] = useState(() => Number(localStorage.getItem(KEY)) || DEFAULT_WIDTH);
  const [room, setRoom] = useState(Infinity);

  const measure = useCallback((panel: HTMLElement | null) => {
    const row = panel?.parentElement;
    if (!row) return;
    const observer = new ResizeObserver(() => setRoom(row.clientWidth));
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  function resize(next: number) {
    const width = clampPanelWidth(next, window.innerWidth, room);
    localStorage.setItem(KEY, String(width));
    setPreferred(width);
  }

  function reset() {
    localStorage.removeItem(KEY);
    setPreferred(DEFAULT_WIDTH);
  }

  return {
    width: clampPanelWidth(preferred, window.innerWidth, room),
    max: maxPanelWidth(window.innerWidth, room),
    measure,
    resize,
    reset,
  };
}
