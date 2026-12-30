import { Check, ChevronsUpDown } from 'lucide-react';
import { useState } from 'react';
import { ModelBadges } from '@/components/ModelBadges';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatContext } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ModelInfo, ModelProvider } from '@/types/api';

interface Props {
  provider: ModelProvider;
  value?: string;
  onChange: (model: string) => void;
  onOpen: () => void;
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

export function ModelCombobox({ provider, value, onChange, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const selected = provider.models.find((model) => model.id === value);

  function change(next: boolean) {
    setOpen(next);
    if (next) onOpen();
  }

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          role="combobox"
          aria-expanded={open}
          aria-label={`Model: ${selected?.display_name ?? selected?.name ?? 'none'}`}
          className="max-w-full min-w-0 justify-between font-normal"
          disabled={!selected}
        >
          <span className="truncate">{selected?.display_name ?? selected?.name ?? 'No models'}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(30rem,calc(100vw-2rem))] p-0">
        <Command filter={matches} defaultValue={value} label="Search models">
          <CommandInput placeholder="Search models" />
          <CommandList className="max-h-80">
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
                        onSelect={() => {
                          onChange(model.id);
                          setOpen(false);
                        }}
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
      </PopoverContent>
    </Popover>
  );
}
