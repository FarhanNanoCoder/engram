import { FileCode2, FileText, PanelRightOpen } from 'lucide-react';
import { createContext, use, type ComponentProps, type ReactElement } from 'react';
import { blockSize, blockTitle, isBigBlock, languageLabel, toSnippet, type CodeSnippet } from './codeInfo';
import { useCodePanel } from './codePanelStore';
import { CodeView } from './CodeView';
import { CopyButton } from './CopyButton';

/** A still-growing answer keeps every block inline, so none flips to a card mid-stream. */
export const StreamingContext = createContext(false);

/** react-markdown's `pre`: the fence language and source sit on its `code` child. */
export function CodeBlock({ children }: ComponentProps<'pre'>) {
  const streaming = use(StreamingContext);
  const { className, children: code } = (children as ReactElement<ComponentProps<'code'>>).props;
  const snippet = toSnippet(String(code ?? ''), /language-(\S+)/.exec(className ?? '')?.[1]);

  if (!streaming && isBigBlock(snippet.code)) return <CodeCard {...snippet} />;

  return (
    <figure className="bg-card my-3 overflow-hidden rounded-xl border">
      <figcaption className="bg-muted/60 text-muted-foreground flex items-center justify-between border-b py-1 pr-1.5 pl-4 text-xs font-semibold">
        {languageLabel(snippet.language)}
        <CopyButton code={snippet.code} />
      </figcaption>
      <CodeView {...snippet} />
    </figure>
  );
}

function CodeCard(snippet: CodeSnippet) {
  const panel = useCodePanel();
  const Icon = snippet.language === 'text' ? FileText : FileCode2;
  const active = panel.snippet?.code === snippet.code;

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => panel.open(snippet)}
      className="group bg-card hover:border-primary/60 aria-pressed:border-primary focus-visible:ring-ring my-3 block w-full overflow-hidden rounded-xl border text-left transition-colors outline-none focus-visible:ring-2"
    >
      <span className="flex items-center gap-3 px-3 py-2.5">
        <span className="bg-primary/10 text-link flex size-9 shrink-0 items-center justify-center rounded-lg">
          <Icon className="size-4.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 leading-5">
          <span className="block truncate font-semibold">{blockTitle(snippet)}</span>
          {blockTitle(snippet) !== blockSize(snippet) && (
            <span className="text-muted-foreground block text-xs">{blockSize(snippet)}</span>
          )}
        </span>
        <span className="text-link flex shrink-0 items-center gap-1.5 text-xs font-semibold">
          <PanelRightOpen className="size-4" aria-hidden="true" />
          Open
        </span>
      </span>
      <span
        aria-hidden="true"
        className="bg-muted/40 text-muted-foreground block h-20 overflow-hidden border-t px-4 py-2 font-mono text-xs leading-5 whitespace-pre [mask-image:linear-gradient(black_35%,transparent)]"
      >
        {snippet.code.split('\n', 4).join('\n')}
      </span>
    </button>
  );
}
