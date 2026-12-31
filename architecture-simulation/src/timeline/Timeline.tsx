import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import type { Player } from '../engine/usePlayer.ts';

const button = 'hover:bg-muted grid size-8 place-items-center rounded-lg border disabled:opacity-40';

export function Timeline({ player }: { player: Player }) {
  const { scenario, index, playing, speed } = player;
  const last = scenario.steps.length - 1;
  const step = scenario.steps[index];
  return (
    <div className="bg-card shrink-0 rounded-2xl border px-3 py-2">
      <div className="mb-1.5 flex items-baseline gap-2">
        <span className="bg-primary/15 text-link rounded-md px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap">{step.phase}</span>
        <h2 className="truncate text-sm font-extrabold">{step.title}</h2>
        <span className="text-muted-foreground ml-auto text-xs whitespace-nowrap tabular-nums">
          step {index + 1} / {last + 1}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button className={button} onClick={player.restart} aria-label="Restart">
          <RotateCcw className="size-4" />
        </button>
        <button className={button} onClick={player.back} disabled={index === 0} aria-label="Step back">
          <ChevronLeft className="size-4" />
        </button>
        <button className="bg-primary text-primary-foreground grid size-8 place-items-center rounded-lg" onClick={player.toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <button className={button} onClick={player.next} disabled={index === last} aria-label="Step forward">
          <ChevronRight className="size-4" />
        </button>
        <input type="range" min={0} max={last} value={index} onChange={(e) => player.scrub(Number(e.target.value))} aria-label="Scrub timeline" className="accent-primary mx-2 min-w-0 flex-1" />
        <select value={speed} onChange={(e) => player.setSpeed(Number(e.target.value))} aria-label="Speed" className="bg-card rounded-lg border px-1 py-1 text-xs">
          {[0.5, 1, 2, 4].map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
