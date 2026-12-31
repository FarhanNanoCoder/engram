import { useCallback, useEffect, useMemo, useState } from 'react';
import { scenarios } from '../scenarios/index.ts';

/** `#new-chat` or `#new-chat/5` (1-based step). */
function fromHash() {
  const [id, step] = location.hash.slice(1).split('/');
  const scenario = scenarios.find((s) => s.id === id) ?? scenarios[0];
  const index = Math.min(Math.max((Number(step) || 1) - 1, 0), scenario.steps.length - 1);
  return { scenario, index };
}

export function usePlayer() {
  const [position, setPosition] = useState(fromHash);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const { scenario, index } = position;
  const last = scenario.steps.length - 1;

  const seek = useCallback((to: number) => {
    setPosition((p) => ({ ...p, index: Math.min(Math.max(to, 0), p.scenario.steps.length - 1) }));
  }, []);

  const controls = useMemo(
    () => ({
      next: () => (setPlaying(false), setPosition((p) => ({ ...p, index: Math.min(p.index + 1, p.scenario.steps.length - 1) }))),
      back: () => (setPlaying(false), setPosition((p) => ({ ...p, index: Math.max(p.index - 1, 0) }))),
      restart: () => (setPlaying(false), seek(0)),
      scrub: (to: number) => (setPlaying(false), seek(to)),
      select: (id: string) => {
        setPlaying(false);
        setPosition({ scenario: scenarios.find((s) => s.id === id) ?? scenarios[0], index: 0 });
      },
    }),
    [seek],
  );

  const toggle = useCallback(() => {
    if (!playing && index === last) seek(0);
    setPlaying(!playing);
  }, [playing, index, last, seek]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (index >= last) setPlaying(false);
      else seek(index + 1);
    }, 2800 / speed);
    return () => clearTimeout(timer);
  }, [playing, index, last, speed, seek]);

  useEffect(() => {
    history.replaceState(null, '', `#${scenario.id}/${index + 1}`);
  }, [scenario, index]);

  useEffect(() => {
    const onHash = () => setPosition(fromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || target.matches('input, select, textarea')) return;
      // a keyboard-focused button keeps its own space behaviour
      if (e.key === ' ' && !target.matches('button:focus-visible')) toggle();
      else if (e.key === 'ArrowRight') controls.next();
      else if (e.key === 'ArrowLeft') controls.back();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, controls]);

  return { scenario, index, playing, speed, setSpeed, toggle, ...controls };
}

export type Player = ReturnType<typeof usePlayer>;
