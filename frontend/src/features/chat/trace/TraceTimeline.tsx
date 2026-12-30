import { motion } from 'motion/react';
import type { TraceItem } from '@/types/api';
import { ThinkingBlock } from './ThinkingBlock';
import { ToolStep } from './ToolStep';

export function TraceTimeline({ trace, live }: { trace: TraceItem[]; live: boolean }) {
  if (!trace.length) return null;
  return (
    <ol className="flex flex-col gap-2" aria-label="Agent steps">
      {trace.map((item, position) => (
        <motion.li key={position} initial={live ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }}>
          {item.type === 'thinking' ? <ThinkingBlock item={item} /> : <ToolStep item={item} />}
        </motion.li>
      ))}
    </ol>
  );
}
