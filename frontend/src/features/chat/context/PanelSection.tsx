import type { ReactNode } from 'react';

export function PanelSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {title && <h2 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">{title}</h2>}
      {children}
    </section>
  );
}
