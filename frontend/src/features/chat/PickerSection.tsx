import type { ReactNode } from 'react';

export function PickerSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 shrink-0 flex-col gap-1.5">
      <legend className="text-muted-foreground mb-1.5 text-xs font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}
