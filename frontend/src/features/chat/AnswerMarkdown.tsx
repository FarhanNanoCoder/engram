import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CITATION_PREFIX, remarkCitations } from './citations';
import { CodeBlock, StreamingContext } from './markdown/CodeBlock';
import { MarkdownTable } from './markdown/MarkdownTable';

interface Props {
  content: string;
  citationIndexes: number[];
  streaming: boolean;
  onCite: (index: number) => void;
}

export function AnswerMarkdown({ content, citationIndexes, streaming, onCite }: Props) {
  return (
    <StreamingContext value={streaming}>
      <div className="markdown">
        <Markdown
          remarkPlugins={[remarkGfm, remarkCitations(citationIndexes)]}
          components={{
            a: ({ href, children }) => {
              if (!href?.startsWith(CITATION_PREFIX)) {
                return (
                  <a href={href} target="_blank" rel="noreferrer">
                    {children}
                  </a>
                );
              }
              const index = Number(href.slice(CITATION_PREFIX.length));
              return (
                <button
                  type="button"
                  className="text-link hover:bg-primary/15 focus-visible:ring-ring rounded px-0.5 text-xs font-semibold outline-none focus-visible:ring-2"
                  aria-label={`Show source ${index}`}
                  onClick={() => onCite(index)}
                >
                  {children}
                </button>
              );
            },
            img: ({ alt }) => <span>{alt}</span>,
            pre: CodeBlock,
            table: MarkdownTable,
          }}
        >
          {content}
        </Markdown>
      </div>
    </StreamingContext>
  );
}
