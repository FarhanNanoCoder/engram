import { cn } from '@/lib/utils';
import type { ModelProvider, ProviderId } from '@/types/api';

interface Props {
  name: string;
  providers: ModelProvider[];
  value: ProviderId;
  disabled: (provider: ModelProvider) => boolean;
  onChange: (provider: ProviderId) => void;
}

export function ProviderToggle({ name, providers, value, disabled, onChange }: Props) {
  return (
    <div className="bg-muted grid auto-cols-fr grid-flow-col gap-1 rounded-lg p-1">
      {providers.map((item) => (
        <label
          key={item.id}
          title={item.error ?? undefined}
          className={cn(
            'has-checked:bg-background relative has-checked:shadow-sm has-focus-visible:ring-ring/50 flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1 text-sm has-focus-visible:ring-[3px]',
            disabled(item) && 'text-muted-foreground cursor-not-allowed',
          )}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={item.id === value}
            disabled={disabled(item)}
            onChange={() => onChange(item.id)}
          />
          <span
            aria-hidden="true"
            className={cn('size-1.5 shrink-0 rounded-full', item.available ? 'bg-primary' : 'bg-destructive')}
          />
          <span className="truncate">{item.label}</span>
          {!item.available && <span className="sr-only">(unavailable)</span>}
        </label>
      ))}
    </div>
  );
}
