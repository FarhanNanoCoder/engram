import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LabeledInput } from '@/components/LabeledInput';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebounced } from '@/hooks/useDebounced';
import { useOllamaInspect } from '@/hooks/useOllamaInspect';
import { OllamaInspectCard } from './OllamaInspectCard';

const NAME = /^([a-z0-9._-]+\/)?[a-z0-9._-]+(:[a-z0-9._-]+)?$/;
const SUGGESTIONS = ['qwen3:8b', 'llama3.1:8b', 'qwen2.5-coder:7b', 'mistral-nemo'];

export function AddLocalModelForm() {
  const [name, setName] = useState('');
  const typed = name.trim();
  const settled = useDebounced(typed, 400);
  const valid = typed.length <= 200 && NAME.test(typed);
  const inspect = useOllamaInspect(valid && settled === typed ? typed : null);
  const checking = valid && (settled !== typed || inspect.isLoading);
  const root = useRef<HTMLDivElement>(null);
  const location = useLocation();

  // Another settings card can ask for a model to be filled in here.
  useEffect(() => {
    const { addModel } = (location.state ?? {}) as { addModel?: string };
    if (!addModel) return;
    setName(addModel);
    root.current?.querySelector('input')?.focus({ preventScroll: true });
    root.current?.scrollIntoView({ block: 'center' });
  }, [location]);

  return (
    <div ref={root} className="flex flex-col gap-3">
      <LabeledInput
        label="Add a local model"
        className="[&_input]:font-mono"
        placeholder="llama3.1:8b"
        autoComplete="off"
        spellCheck={false}
        maxLength={200}
        aria-invalid={!!typed && !valid}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      {typed && !valid && (
        <p role="alert" className="text-destructive text-xs">
          Use name or name:tag, in lowercase.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-xs">Suggestions (downloaded if missing):</span>
        {SUGGESTIONS.map((suggestion) => (
          <Button
            key={suggestion}
            variant="outline"
            size="sm"
            className="h-7 rounded-full font-mono text-xs"
            aria-pressed={typed === suggestion}
            onClick={() => setName(suggestion)}
          >
            {suggestion}
          </Button>
        ))}
      </div>
      <div aria-live="polite">
        {checking && <Skeleton className="h-28" role="status" aria-label={`Checking ${typed}`} />}
        {!checking && valid && inspect.error && <p className="text-destructive">{inspect.error.message}</p>}
        {!checking && valid && inspect.data && (
          <OllamaInspectCard key={inspect.data.name} modelId={typed} info={inspect.data} onAdded={() => setName('')} />
        )}
      </div>
    </div>
  );
}
