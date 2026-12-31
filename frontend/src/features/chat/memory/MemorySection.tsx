import type { ReactNode } from 'react';

export function MemorySection({ title, color, children }: { title: string; color: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 font-semibold">
        <span className="size-2 rounded-full" style={{ background: color }} aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}

export const MEMORY_LISTS = [
  { key: 'decisions', title: 'Decisions', item: 'decision', color: 'var(--ctx-completion)' },
  { key: 'open', title: 'Open items', item: 'open item', color: 'var(--ctx-tool-defs)' },
] as const;
