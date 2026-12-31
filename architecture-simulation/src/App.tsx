import { Moon, Sun } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ArchitectureDiagram } from './diagram/ArchitectureDiagram.tsx';
import { stateAt } from './engine/reducer.ts';
import { usePlayer } from './engine/usePlayer.ts';
import { Inspector } from './inspector/Inspector.tsx';
import { ChatPreview } from './preview/ChatPreview.tsx';
import { DocumentPreview } from './preview/DocumentPreview.tsx';
import { Timeline } from './timeline/Timeline.tsx';
import { ScenarioPicker } from './ScenarioPicker.tsx';

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    document.documentElement.classList.toggle('dark', !dark);
    localStorage.setItem('engram.sim.theme', dark ? 'light' : 'dark');
    setDark(!dark);
  };
  return (
    <button onClick={toggle} aria-label="Toggle theme" className="hover:bg-muted rounded-lg border p-1.5">
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

export function App() {
  const player = usePlayer();
  const { scenario, index } = player;
  const step = scenario.steps[index];
  const state = useMemo(() => stateAt(scenario, index), [scenario, index]);

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b px-4">
        <span className="bg-primary text-primary-foreground grid size-7 place-items-center rounded-lg font-extrabold">E</span>
        <h1 className="font-extrabold">Engram architecture simulation</h1>
        <span className="text-muted-foreground hidden text-xs md:inline">scripted examples, no model or API calls</span>
        <span className="text-muted-foreground ml-auto hidden text-xs md:inline">space play/pause · ← → step</span>
        <div className="ml-auto md:ml-2">
          <ThemeToggle />
        </div>
      </header>
      <main className="grid min-h-0 flex-1 grid-cols-1 content-start lg:content-stretch lg:grid-cols-[13.5rem_minmax(0,1fr)_25rem] lg:grid-rows-[minmax(0,1fr)]">
        <ScenarioPicker current={scenario} onSelect={player.select} />
        <section className="flex min-h-0 min-w-0 flex-col gap-2 p-3">
          <ArchitectureDiagram step={step} speed={player.speed} />
          <Timeline player={player} />
          <div className="h-96 min-h-0 lg:h-auto lg:flex-1">
            {state.chat.doc ? <DocumentPreview doc={state.chat.doc} /> : <ChatPreview chat={state.chat} />}
          </div>
        </section>
        <Inspector key={scenario.id} scenario={scenario} step={step} state={state} />
      </main>
    </div>
  );
}
