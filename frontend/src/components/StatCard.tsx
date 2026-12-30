import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface Props {
  label: string;
  value: number;
  hint: string;
  icon: LucideIcon;
  tone: string;
}

export function StatCard({ label, value, hint, icon: Icon, tone }: Props) {
  return (
    <Card className="animate-in fade-in slide-in-from-bottom-2 flex-row items-start justify-between gap-2 p-5">
      <div>
        <p className="text-muted-foreground text-xs font-medium tracking-wider uppercase">{label}</p>
        <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
        <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
      </div>
      <span className={cn('bg-muted rounded-md p-2', tone)}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
    </Card>
  );
}
