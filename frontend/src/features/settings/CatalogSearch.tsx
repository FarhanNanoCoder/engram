import { Check } from 'lucide-react';
import { useState } from 'react';
import { ModelBadges } from '@/components/ModelBadges';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebounced } from '@/hooks/useDebounced';
import { useModelCatalog } from '@/hooks/useModelCatalog';
import { formatContext } from '@/lib/format';
import type { CatalogModelOut } from '@/types/api';

export function CatalogSearch({ onSelect }: { onSelect: (model: CatalogModelOut) => void }) {
  const [query, setQuery] = useState('');
  const { data, error, isLoading } = useModelCatalog(useDebounced(query.trim(), 250));

  return (
    <Command shouldFilter={false} label="Search OpenRouter models">
      <CommandInput placeholder="Search by name, e.g. nemotron nano" value={query} onValueChange={setQuery} />
      <CommandList className="max-h-80">
        {isLoading && (
          <div className="flex flex-col gap-2 p-2" role="status" aria-label="Searching models">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive p-3">
            {error.message}
          </p>
        )}
        {data && <CommandEmpty>No models match. Try fewer words.</CommandEmpty>}
        {data?.map((model) => (
          <CommandItem
            key={model.id}
            value={model.id}
            disabled={model.added}
            className="flex-col items-start gap-1"
            onSelect={() => onSelect(model)}
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{model.name}</span>
              <ModelBadges model={model} />
              {model.added && (
                <span className="text-success flex items-center gap-1 text-xs">
                  <Check className="text-success size-3" />
                  Added
                </span>
              )}
            </span>
            <span className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
              <code className="font-mono wrap-anywhere">{model.id}</code>
              {model.context_length && <span>{formatContext(model.context_length)}</span>}
            </span>
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  );
}
