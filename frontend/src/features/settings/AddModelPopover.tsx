import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { CatalogModelOut } from '@/types/api';
import { CatalogSearch } from './CatalogSearch';
import { CatalogSelection } from './CatalogSelection';

export function AddModelPopover() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<CatalogModelOut | null>(null);

  function change(next: boolean) {
    setOpen(next);
    setSelected(null);
  }

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button>
          <Plus />
          Add model
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(34rem,calc(100vw-2rem))] p-0" aria-label="Add an OpenRouter model">
        {selected ? (
          <CatalogSelection model={selected} onBack={() => setSelected(null)} onAdded={() => change(false)} />
        ) : (
          <CatalogSearch onSelect={setSelected} />
        )}
      </PopoverContent>
    </Popover>
  );
}
