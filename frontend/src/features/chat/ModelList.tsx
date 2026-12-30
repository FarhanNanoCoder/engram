import { Check } from 'lucide-react';
import { ModelBadges } from '@/components/ModelBadges';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { formatContext } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ModelInfo, ModelProvider } from '@/types/api';

interface Props {
  provider: ModelProvider;
  value?: string;
  onChange: (model: string) => void;
}

const matches = (value: string, search: string, keywords: string[] = []) => {
  const text = `${value} ${keywords.join(' ')}`.toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word)) ? 1 : 0;
};

function groups({ id, models }: ModelProvider): [string, ModelInfo[]][] {
  const custom = models.filter((model) => model.custom);
  const rest = models.filter((model) => !model.custom);
  if (id === 'ollama') {
    return [
      ['Your models', custom],
      ['Installed', rest],
    ];
  }
  return [
    ['Your models', custom],
    ['Free', rest.filter((model) => model.free)],
    ['Paid', rest.filter((model) => !model.free)],
  ];
}

export function ModelList({ provider, value, onChange }: Props) {
  return (
    <Command filter={matches} defaultValue={value} label="Search models" className="h-auto shrink-0 border">
      <CommandInput placeholder="Search models" />
      <CommandList className="max-h-56">
        <CommandEmpty>No models match.</CommandEmpty>
        {groups(provider).map(
          ([heading, models]) =>
            models.length > 0 && (
              <CommandGroup key={heading} heading={heading}>
                {models.map((model) => (
                  <CommandItem
                    key={model.id}
                    value={model.id}
                    keywords={[model.name, model.display_name ?? '']}
                    onSelect={() => onChange(model.id)}
                  >
                    <Check className={cn(model.id !== value && 'invisible')} />
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="wrap-anywhere">{model.display_name ?? model.name}</span>
                      <ModelBadges model={{ ...model, free: provider.id !== 'ollama' && model.free }} />
                    </span>
                    {model.context_length && (
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {formatContext(model.context_length)}
                      </span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ),
        )}
      </CommandList>
    </Command>
  );
}
