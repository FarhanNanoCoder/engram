import { motion } from 'motion/react';
import { usedTokens } from '../engine/reducer.ts';
import { SEGMENTS, type Breakdown, type Segment } from '../engine/types.ts';

const LABEL: Record<Segment, [string, string]> = {
  system: ['System', 'var(--ctx-system)'],
  tool_definitions: ['Tool definitions', 'var(--ctx-tool-defs)'],
  memory: ['Memory', 'var(--ctx-memory)'],
  recalled: ['Recalled', 'var(--ctx-recalled)'],
  history: ['History', 'var(--ctx-history)'],
  artifacts: ['Artifacts', 'var(--ctx-artifacts)'],
  user_message: ['User message', 'var(--ctx-user)'],
  tool_calls: ['Tool calls', 'var(--ctx-tool-calls)'],
  tool_results: ['Tool results', 'var(--ctx-tool-results)'],
  completion: ['Completion', 'var(--ctx-completion)'],
};
const COMPLETION_RESERVE = 2048;

function Bar({ context, total }: { context: Breakdown; total: number }) {
  return (
    <div className="bg-muted flex h-6 overflow-hidden rounded-lg">
      {SEGMENTS.map((s) => (
        <motion.div key={s} title={LABEL[s][0]} style={{ background: LABEL[s][1] }} initial={false} animate={{ width: `${(context[s] / total) * 100}%` }} />
      ))}
    </div>
  );
}

export function ContextTab({ context, window }: { context: Breakdown; window: number }) {
  const used = usedTokens(context);
  const budget = Math.max(window - COMPLETION_RESERVE, window / 2);
  const input = used - context.completion;
  return (
    <div>
      <p className="mb-2 text-sm">
        <b className="text-lg tabular-nums">{used.toLocaleString('en')}</b> of {window.toLocaleString('en')} tokens ({Math.round((used / window) * 100)}%)
      </p>
      <p className="text-muted-foreground mb-1 text-xs">Whole window. The line is the input budget, {budget.toLocaleString('en')}.</p>
      <div className="relative mb-4">
        <Bar context={context} total={Math.max(window, used)} />
        <span className="bg-foreground absolute -top-1 -bottom-1 w-0.5" style={{ left: `${(budget / Math.max(window, used)) * 100}%` }} />
      </div>
      <p className="text-muted-foreground mb-1 text-xs">Zoomed to what is used</p>
      <Bar context={context} total={used || 1} />
      {input > budget && <p className="text-destructive mt-2 text-xs font-bold">Input is {(input - budget).toLocaleString('en')} tokens over budget: it will be trimmed before the call.</p>}
      <table className="mt-3 w-full text-sm">
        <tbody>
          {SEGMENTS.map((s) => (
            <tr key={s} className="border-b">
              <td className="py-1.5">
                <span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: LABEL[s][1] }} />
                {LABEL[s][0]}
              </td>
              <td className="text-right font-mono text-xs tabular-nums">{context[s].toLocaleString('en')}</td>
            </tr>
          ))}
          <tr>
            <td className="py-1.5">
              <span className="bg-muted mr-2 inline-block size-2.5 rounded-sm border" />
              Free space
            </td>
            <td className="text-right font-mono text-xs tabular-nums">{Math.max(window - used, 0).toLocaleString('en')}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-muted-foreground mt-3 text-xs">Estimates, counted with tiktoken. The app reports the largest LLM call of the turn plus the answer.</p>
    </div>
  );
}
