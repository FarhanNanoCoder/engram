import { Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  title: string;
  icon?: LucideIcon;
  children?: ReactNode;
}

export function EmptyState({ title, icon: Icon = Inbox, children }: Props) {
  return (
    <div className="animate-in fade-in zoom-in-95 flex flex-col items-center gap-2 p-10 text-center">
      <div className="bg-primary/10 text-link mb-1 flex size-10 items-center justify-center rounded-lg">
        <Icon className="size-5" aria-hidden="true" />
      </div>
      <strong className="font-semibold tracking-tight">{title}</strong>
      {children && <p className="text-muted-foreground max-w-sm text-sm">{children}</p>}
    </div>
  );
}
