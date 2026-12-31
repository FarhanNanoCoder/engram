import { useState } from 'react';
import type { SimState } from '../engine/reducer.ts';
import type { InspectorTab as Tab, Scenario, Step } from '../engine/types.ts';
import { ContextTab } from './ContextTab.tsx';
import { DatabaseTab } from './DatabaseTab.tsx';

export function Inspector({ scenario, step, state }: { scenario: Scenario; step: Step; state: SimState }) {
  const [tab, setTab] = useState<Tab>(scenario.tab ?? 'Payload');
  const tabs: Tab[] = scenario.contextWindow ? ['Payload', 'Database', 'Context window'] : ['Payload', 'Database'];
  const changes = step.db?.length ?? 0;

  return (
    <aside className="flex min-h-0 min-w-0 flex-col border-t lg:border-t-0 lg:border-l">
      <p className="bg-card border-b px-4 py-3 text-sm leading-relaxed" aria-live="polite">
        {step.explain}
      </p>
      <div role="tablist" className="flex gap-1 border-b px-3 py-2">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-lg px-2.5 py-1 text-xs font-bold ${tab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
            {t}
            {t === 'Database' && changes > 0 && <span className="bg-warning text-background ml-1.5 rounded-full px-1.5 text-[10px]">{changes}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto p-3">
        {tab === 'Payload' &&
          (step.payload?.length ? (
            step.payload.map((p, i) => (
              <figure key={`${step.id}-${i}`} className="mb-3">
                <figcaption className="text-muted-foreground mb-1 text-xs font-bold">{p.title}</figcaption>
                <pre className="bg-muted/60 overflow-x-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
                  {typeof p.body === 'string' ? p.body : JSON.stringify(p.body, null, 2)}
                </pre>
              </figure>
            ))
          ) : (
            <p className="text-muted-foreground text-sm">Nothing is sent over the wire in this step.</p>
          ))}
        {tab === 'Database' && <DatabaseTab tables={state.tables} />}
        {tab === 'Context window' && <ContextTab context={state.context} window={scenario.contextWindow!} />}
      </div>
    </aside>
  );
}
