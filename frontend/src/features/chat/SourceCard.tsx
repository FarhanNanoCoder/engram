import { useEffect, useRef } from 'react';
import { formatScore } from '../../lib/format';
import type { Source } from '../../types/api';
import styles from './SourceCard.module.css';

export function SourceCard({ source, active }: { source: Source; active: boolean }) {
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [active]);

  return (
    <li ref={ref} className={`${styles.card} ${active ? styles.active : ''}`} aria-current={active}>
      <div className={styles.header}>
        <strong>
          [{source.index}] {source.document}
        </strong>
        <span className="muted">score {formatScore(source.relevance_score)}</span>
      </div>
      <code className="muted">{source.location}</code>
      <details open={active || undefined}>
        <summary>Snippet</summary>
        <pre>{source.snippet}</pre>
      </details>
    </li>
  );
}
