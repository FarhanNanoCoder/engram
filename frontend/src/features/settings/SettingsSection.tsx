import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/StatusBadge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Props {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  status?: string;
  children: ReactNode;
}

export function SettingsSection({ id, title, description, icon: Icon, status, children }: Props) {
  return (
    <Card id={id} className="animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none scroll-mt-4">
      <CardHeader className="border-b">
        <CardTitle className="flex items-center gap-3">
          <span className="bg-primary/10 text-link flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Icon className="size-[18px]" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1">
            <h2 id={`${id}-title`}>{title}</h2>
            <CardDescription className="font-normal">{description}</CardDescription>
          </div>
        </CardTitle>
        {status && (
          <CardAction>
            <StatusBadge status={status} />
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-6 text-sm">{children}</CardContent>
    </Card>
  );
}
