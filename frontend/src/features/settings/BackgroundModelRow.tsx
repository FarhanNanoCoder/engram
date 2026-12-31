import { ChevronDown, Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ModelList } from '@/features/chat/ModelList';
import { ProviderToggle } from '@/features/chat/ProviderToggle';
import type { ModelChoice, ModelProvider, ProviderId } from '@/types/api';

interface Props {
  id: string;
  title: string;
  description: string;
  localDefault: string;
  choice: ModelChoice;
  providers: ModelProvider[];
  hasKey: boolean;
  downloading: boolean;
  error?: string;
  onChange: (choice: ModelChoice) => void;
}

export function BackgroundModelRow(props: Props) {
  const { id, title, description, localDefault, choice, providers, hasKey, downloading, error, onChange } = props;
  const [open, setOpen] = useState(false);
  const provider = providers.find((item) => item.id === choice.provider);
  // Ollama reports an untagged name back as name:latest.
  const selected = provider?.models.find((item) => item.id === choice.model || item.id === `${choice.model}:latest`);
  const missing = choice.provider === 'ollama' && !!provider?.available && !selected;

  function switchProvider(next: ProviderId) {
    const target = providers.find((item) => item.id === next);
    const model = next === 'ollama' ? localDefault : target?.default_model || target?.models[0]?.id;
    if (model) onChange({ provider: next, model });
  }

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-3 rounded-lg border p-4">
      <div>
        <h3 id={`${id}-label`} className="font-semibold">
          {title}
        </h3>
        <p className="text-muted-foreground text-xs">{description}</p>
      </div>
      <div className="grid items-center gap-2 sm:grid-cols-[18rem_minmax(0,1fr)]">
        <ProviderToggle
          name={`${id}-provider`}
          providers={providers}
          value={choice.provider}
          disabled={(item) => item.id === 'openrouter' && !hasKey}
          onChange={switchProvider}
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="min-w-0 justify-between font-normal" aria-label={`${title} model: ${choice.model}`}>
              <span className="truncate font-mono text-xs">{selected?.display_name ?? choice.model}</span>
              <ChevronDown className="opacity-50" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[min(26rem,calc(100vw-2rem))] p-0" aria-label={`${title} model`}>
            {provider && (
              <ModelList
                key={provider.id}
                provider={provider}
                value={selected?.id}
                onChange={(model) => {
                  setOpen(false);
                  if (model !== choice.model) onChange({ provider: provider.id, model });
                }}
              />
            )}
          </PopoverContent>
        </Popover>
      </div>
      {missing && (
        <p className="text-warning flex flex-wrap items-center gap-x-2 text-xs">
          <span>
            <code className="font-mono">{choice.model}</code> {downloading ? 'is still downloading.' : 'is not installed.'}
          </span>
          {!downloading && (
            <Link
              to="."
              replace
              state={{ addModel: choice.model }}
              className="text-link flex items-center gap-1 font-medium underline underline-offset-4"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Download it under Local models
            </Link>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
