import type { ComponentProps } from 'react';

export function MarkdownTable({ children }: ComponentProps<'table'>) {
  return (
    <div className="my-3 overflow-x-auto rounded-lg border">
      <table>{children}</table>
    </div>
  );
}
