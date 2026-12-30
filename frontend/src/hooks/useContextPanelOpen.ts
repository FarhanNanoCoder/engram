import { useState } from 'react';

const STORAGE_KEY = 'engram.context-panel-open';

export function useContextPanelOpen() {
  const [open, setOpen] = useState(() => localStorage.getItem(STORAGE_KEY) === 'true');

  function toggle() {
    localStorage.setItem(STORAGE_KEY, String(!open));
    setOpen(!open);
  }

  return [open, toggle] as const;
}
