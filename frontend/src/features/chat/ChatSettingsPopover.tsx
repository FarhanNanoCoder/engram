import { ChevronDown, Cloud, Cpu, Settings } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDocuments } from '@/hooks/useDocuments';
import type { useModelSelection } from '@/hooks/useModelSelection';
import { ModelPicker } from './ModelPicker';
import { PickerSection } from './PickerSection';

interface Props {
  models: ReturnType<typeof useModelSelection>;
  repositoryId: string;
  onRepositoryChange: (repositoryId: string) => void;
}

export function ChatSettingsPopover({ models, repositoryId, onRepositoryChange }: Props) {
  const [open, setOpen] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const { data: documents = [] } = useDocuments();
  const sources = [
    { id: '', name: 'All knowledge' },
    ...documents.filter((doc) => doc.source_type === 'github'),
  ];
  const source = sources.find((item) => item.id === repositoryId)?.name ?? 'All knowledge';

  const { catalog, current } = models;
  const selected = current?.provider.models.find((model) => model.id === current.model);
  const name = catalog.isLoading ? 'Loading models' : (selected?.display_name ?? selected?.name ?? 'No model');
  const warning = !catalog.isLoading && (!current || models.blocked);
  const Icon = current && current.provider.id !== 'ollama' ? Cloud : Cpu;
  const label = `Model: ${name}. Source: ${source}${warning ? '. Model unavailable' : ''}`;

  function change(next: boolean) {
    setOpen(next);
    if (next) void catalog.refetch();
  }

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="min-w-0 shrink font-normal" aria-label={label} title={label}>
          <span className="relative">
            <Icon aria-hidden="true" />
            {warning && <span className="bg-destructive absolute -top-1 -right-1 size-2 rounded-full" />}
          </span>
          <span className="max-w-56 min-w-0 truncate">{name}</span>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <span className="text-muted-foreground max-w-40 min-w-0 shrink-2 truncate">{source}</span>
          <ChevronDown className="opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={content}
        align="end"
        collisionPadding={8}
        aria-label="Model and source"
        className="flex max-h-(--radix-popover-content-available-height) w-[calc(100vw-1rem)] flex-col gap-4 overflow-y-auto p-3 sm:w-96"
        onOpenAutoFocus={(event) => {
          const search = content.current?.querySelector<HTMLElement>('[cmdk-input]');
          if (!search) return;
          event.preventDefault();
          search.focus({ preventScroll: true });
        }}
      >
        <ModelPicker {...models} onModelPicked={() => setOpen(false)} />
        <PickerSection title="Source">
          <div className="flex max-h-40 flex-col overflow-y-auto">
            {sources.map((item) => (
              <label
                key={item.id}
                className="hover:bg-accent hover:text-accent-foreground flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm"
              >
                <input
                  type="radio"
                  name="chat-source"
                  className="accent-primary scheme-light dark:scheme-dark"
                  checked={item.id === repositoryId}
                  onChange={() => onRepositoryChange(item.id)}
                />
                <span className="min-w-0 truncate">{item.name}</span>
              </label>
            ))}
          </div>
        </PickerSection>
        <Link
          to="/settings"
          className="text-link flex shrink-0 items-center gap-2 border-t pt-3 text-xs underline-offset-4 hover:underline"
        >
          <Settings className="size-3.5" aria-hidden="true" />
          Add models in Settings
        </Link>
      </PopoverContent>
    </Popover>
  );
}
