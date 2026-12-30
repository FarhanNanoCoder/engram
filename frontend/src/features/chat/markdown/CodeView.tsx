import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { lineCount, type CodeSnippet } from './codeInfo';
import { highlight } from './highlight';

interface Props extends CodeSnippet {
  lineNumbers?: boolean;
  className?: string;
}

/** Never wraps, so diagrams keep their shape and line numbers stay aligned. */
export function CodeView({ code, language, lineNumbers, className }: Props) {
  const html = useMemo(() => highlight(code, language), [code, language]);

  return (
    <div className={cn('syntax flex overflow-auto font-mono text-[13px] leading-6', className)}>
      {lineNumbers && (
        <pre aria-hidden="true" className="text-muted-foreground/70 bg-card sticky left-0 border-r py-3 pr-3 pl-4 text-right select-none">
          {Array.from({ length: lineCount(code) }, (_, line) => line + 1).join('\n')}
        </pre>
      )}
      <pre tabIndex={0} className="focus-visible:ring-ring min-w-max flex-1 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-inset">
        {html === null ? <code>{code}</code> : <code dangerouslySetInnerHTML={{ __html: html }} />}
      </pre>
    </div>
  );
}
