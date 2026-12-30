export const DEFAULT_WIDTH = 520;
export const MIN_WIDTH = 360;
const MAX_WIDTH = 900;
const MIN_CHAT = 400;

/** `room` is the row the chat and panel share, so wide side navigation cannot squeeze the chat out. */
export const maxPanelWidth = (viewport: number, room: number) =>
  Math.max(MIN_WIDTH, Math.round(Math.min(MAX_WIDTH, viewport * 0.6, room - MIN_CHAT)));

export const clampPanelWidth = (width: number, viewport: number, room: number) =>
  Math.round(Math.min(Math.max(width, MIN_WIDTH), maxPanelWidth(viewport, room)));
