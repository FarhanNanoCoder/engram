import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { McpToolOut } from '@/types/api';

interface Props {
  tool: McpToolOut;
  enabled: boolean;
  pending: boolean;
  onToggle: (enabled: boolean) => void;
}

export function McpToolRow({ tool: { name, description, exposed_name }, enabled, pending, onToggle }: Props) {
  return (
    <li className="flex items-start gap-2 py-2">
      <div className="min-w-0 flex-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} className="text-xs font-medium wrap-anywhere">
              {name}
            </span>
          </TooltipTrigger>
          <TooltipContent className="font-mono">{exposed_name}</TooltipContent>
        </Tooltip>
        {description && <p className="text-muted-foreground line-clamp-2 text-xs">{description}</p>}
      </div>
      <Switch size="sm" aria-label={`Enable tool ${name}`} checked={enabled} disabled={pending} onCheckedChange={onToggle} />
    </li>
  );
}
