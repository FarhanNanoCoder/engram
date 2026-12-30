import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CITATION_PREFIX, linkCitations } from './citations';
import styles from './AnswerMarkdown.module.css';

interface Props {
  content: string;
  citationIndexes: number[];
  onCite: (index: number) => void;
}

export function AnswerMarkdown({ content, citationIndexes, onCite }: Props) {
  return (
    <div className={styles.markdown}>
      <Markdown
        remarkPlugins={[remarkGfm]}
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
                className={styles.citation}
                aria-label={`Show source ${index}`}
                onClick={() => onCite(index)}
              >
                {children}
              </button>
            );
          },
          img: ({ alt }) => <span>{alt}</span>,
        }}
      >
        {linkCitations(content, citationIndexes)}
      </Markdown>
    </div>
  );
}
