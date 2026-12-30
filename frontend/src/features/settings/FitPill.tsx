import { Badge } from '@/components/ui/badge';
import type { OllamaModelInfo } from '@/types/api';

const FITS = {
  good: ['Runs well on this device', 'bg-success/15 text-success'],
  tight: ['May be slow — uses most of your memory', 'bg-warning/15 text-warning'],
  too_large: ['Too large for this device', 'bg-destructive/15 text-destructive'],
  unknown: ['Device fit unknown', 'bg-muted text-muted-foreground'],
} as const;

export function FitPill({ fit, reason }: { fit: OllamaModelInfo['fit']; reason: string }) {
  const [label, tone] = FITS[fit];
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant="secondary" className={tone}>
        {label}
      </Badge>
      <p className="text-muted-foreground text-xs">{reason}</p>
    </div>
  );
}
