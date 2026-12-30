import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { ModelInfo } from '@/types/api';

const NO_TOOLS = "This model can't call tools — Engram searches your documents first and answers in one step";

type Capabilities = Pick<ModelInfo, 'free' | 'supports_reasoning' | 'supports_tools'>;

/** `explain` adds a focusable tooltip; leave it off inside other controls such as select items. */
export function ModelBadges({ model, explain }: { model: Capabilities; explain?: boolean }) {
  const noTools = (
    <Badge
      variant="outline"
      className="border-warning/40 text-warning"
      title={explain ? undefined : NO_TOOLS}
      tabIndex={explain ? 0 : undefined}
    >
      No tools
    </Badge>
  );
  return (
    <>
      {model.free && (
        <Badge variant="secondary" className="bg-success/15 text-success">
          Free
        </Badge>
      )}
      {model.supports_reasoning && (
        <Badge variant="secondary" className="bg-primary/15 text-link">
          Reasoning
        </Badge>
      )}
      {model.supports_tools === false &&
        (explain ? (
          <Tooltip>
            <TooltipTrigger asChild>{noTools}</TooltipTrigger>
            <TooltipContent className="max-w-xs">{NO_TOOLS}</TooltipContent>
          </Tooltip>
        ) : (
          noTools
        ))}
    </>
  );
}
