import type { Scenario } from './engine/types.ts';
import { scenarios } from './scenarios/index.ts';

const GROUPS = ['Chat', 'Ingestion', 'Tools'] as const;
const family = (s: Scenario) => s.variantOf ?? s.id;
const cards = scenarios.filter((s, i) => scenarios.findIndex((o) => family(o) === family(s)) === i);

export function ScenarioPicker({ current, onSelect }: { current: Scenario; onSelect: (id: string) => void }) {
  return (
    <nav aria-label="Scenarios" className="flex gap-2 overflow-x-auto border-b p-3 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0">
      {GROUPS.map((group) => (
        <div key={group} className="flex gap-2 lg:flex-col lg:gap-1.5">
          <h2 className="text-muted-foreground hidden text-[11px] font-bold tracking-wider uppercase lg:block">{group}</h2>
          {cards
            .filter((s) => s.group === group)
            .map((s) => {
              const active = family(s) === family(current);
              const variants = scenarios.filter((o) => family(o) === family(s));
              return (
                <div key={s.id} className={`w-52 shrink-0 rounded-xl border transition-colors lg:w-auto ${active ? 'border-primary bg-primary/10' : 'hover:bg-muted'}`}>
                  <button onClick={() => onSelect(s.id)} aria-current={active} className="w-full px-2.5 py-1.5 text-left">
                    <span className="block text-[13px] font-bold">{s.title}</span>
                    <span className="text-muted-foreground block text-[11px] leading-snug">{s.blurb}</span>
                  </button>
                  {active && variants.length > 1 && (
                    <div className="bg-muted mx-2 mb-2 flex rounded-lg p-0.5">
                      {variants.map((v) => (
                        <button
                          key={v.id}
                          onClick={() => onSelect(v.id)}
                          aria-pressed={v.id === current.id}
                          className={`flex-1 rounded-md px-1 py-1 text-[11px] font-semibold ${v.id === current.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}
                        >
                          {v.variantLabel}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      ))}
    </nav>
  );
}
