import { Copy, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface Props {
  content: string;
  disabled: boolean;
  onRetry: () => void;
}

export function ResponseActions({ content, disabled, onRetry }: Props) {
  function copy() {
    navigator.clipboard.writeText(content).then(
      () => toast.success('Answer copied'),
      () => toast.error('Could not copy the answer'),
    );
  }

  return (
    <div className="text-muted-foreground ml-auto flex gap-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Retry" disabled={disabled} onClick={onRetry}>
            <RotateCcw />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Retry</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Copy answer" onClick={copy}>
            <Copy />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy</TooltipContent>
      </Tooltip>
    </div>
  );
}
