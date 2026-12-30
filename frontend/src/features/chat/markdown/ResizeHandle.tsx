import type { KeyboardEvent, PointerEvent } from 'react';
import { MIN_WIDTH } from './panelWidth';

const STEP = 24;

interface Props {
  width: number;
  max: number;
  onResize: (width: number) => void;
  onReset: () => void;
  onDragging: (dragging: boolean) => void;
}

/** Left edge of a right-docked panel: drag or arrow keys to resize, double-click to reset. */
export function ResizeHandle({ width, max, onResize, onReset, onDragging }: Props) {
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    onDragging(true);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    onResize(event.currentTarget.parentElement!.getBoundingClientRect().right - event.clientX);
  }

  function onKeyDown(event: KeyboardEvent) {
    const next = { ArrowLeft: width + STEP, ArrowRight: width - STEP, Home: MIN_WIDTH, End: max }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onResize(next);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize code panel"
      aria-valuenow={width}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={max}
      tabIndex={0}
      className="hover:bg-primary/40 focus-visible:bg-primary active:bg-primary absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize touch-none transition-colors outline-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onLostPointerCapture={() => onDragging(false)}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  );
}
