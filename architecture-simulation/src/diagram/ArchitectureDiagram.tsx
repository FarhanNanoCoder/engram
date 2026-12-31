import { motion } from 'motion/react';
import type { NodeId, Step } from '../engine/types.ts';
import { EDGES, NODES, route } from './layout.ts';

const W = 134;
const H = 54;

/** Points along the route, starting and ending just outside the end nodes. */
function track(path: NodeId[]) {
  const points = path.map((id) => ({ x: NODES[id].x, y: NODES[id].y }));
  const lerp = (a: (typeof points)[0], b: (typeof points)[0], t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  points[0] = lerp(points[0], points[1], 0.25);
  points[points.length - 1] = lerp(points[points.length - 1], points[points.length - 2], 0.25);
  return { x: points.map((p) => p.x), y: points.map((p) => p.y) };
}

export function ArchitectureDiagram({ step, speed }: { step: Step; speed: number }) {
  const path = step.packet ? route(step.packet.from, step.packet.to) : [];
  const onPath = (a: NodeId, b: NodeId) => path.some((n, i) => (n === a && path[i + 1] === b) || (n === b && path[i + 1] === a));
  const points = step.packet ? track(path) : null;
  const labelWidth = (step.packet?.label.length ?? 0) * 6.4 + 18;

  return (
    <div className="bg-card shrink-0 rounded-2xl border p-2">
      <svg viewBox="0 0 804 405" className="mx-auto block max-h-[46vh] w-full" role="img" aria-label={`Architecture diagram: ${step.title}`}>
        {EDGES.map(([a, b]) => {
          const lit = onPath(a, b);
          return (
            <line
              key={a + b}
              x1={NODES[a].x}
              y1={NODES[a].y}
              x2={NODES[b].x}
              y2={NODES[b].y}
              className={lit ? 'stroke-primary' : 'stroke-border'}
              strokeWidth={lit ? 2.5 : 1.5}
              strokeDasharray={lit ? '6 5' : undefined}
            />
          );
        })}
        {(Object.keys(NODES) as NodeId[]).map((id) => {
          const { x, y, label, sub, icon: Icon } = NODES[id];
          const active = step.active.includes(id);
          return (
            <g key={id} transform={`translate(${x - W / 2} ${y - H / 2})`}>
              {active && (
                <motion.rect x={-5} y={-5} width={W + 10} height={H + 10} rx={17} className="fill-primary/15 stroke-primary/40" initial={{ opacity: 0 }} animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.6, repeat: Infinity }} />
              )}
              <rect width={W} height={H} rx={13} className={active ? 'fill-primary stroke-primary' : 'fill-card stroke-border'} strokeWidth={1.5} />
              <g className={active ? 'text-primary-foreground' : 'text-foreground'}>
                <Icon x={11} y={17} width={20} height={20} />
                <text x={39} y={24} className="fill-current text-[13px] font-extrabold">
                  {label}
                </text>
                <text x={39} y={39} className={`text-[9.5px] ${active ? 'fill-primary-foreground' : 'fill-muted-foreground'}`}>
                  {sub}
                </text>
              </g>
            </g>
          );
        })}
        {points && step.packet && (
          <motion.g
            key={step.id}
            initial={{ x: points.x[0], y: points.y[0] }}
            animate={points}
            transition={{ duration: (0.7 * path.length) / speed, repeat: Infinity, repeatDelay: 0.5, ease: 'easeInOut' }}
          >
            <circle r={6} className="fill-primary stroke-background" strokeWidth={2} />
            <g transform="translate(0 -22)">
              <rect x={-labelWidth / 2} y={-10} width={labelWidth} height={20} rx={10} className="fill-foreground" />
              <text textAnchor="middle" y={4} className="fill-background font-mono text-[10px]">
                {step.packet.label}
              </text>
            </g>
          </motion.g>
        )}
      </svg>
    </div>
  );
}
