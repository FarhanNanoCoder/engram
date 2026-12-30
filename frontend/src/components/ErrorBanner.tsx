import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

export function ErrorBanner({ error, children }: { error: Error | null; children?: ReactNode }) {
  if (!error) return null;
  return (
    <div
      className="border-destructive/40 bg-destructive/10 text-destructive flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
      role="alert"
    >
      <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">{error.message}</span>
      {children}
    </div>
  );
}
