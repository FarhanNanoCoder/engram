import { PanelRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  open: boolean;
  controls: string;
  onToggle: () => void;
}

export function ContextToggle({ open, controls, onToggle }: Props) {
  return (
    <Button
      variant={open ? 'secondary' : 'ghost'}
      size="sm"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
    >
      <PanelRight />
      <span className="max-sm:sr-only">Context</span>
    </Button>
  );
}
