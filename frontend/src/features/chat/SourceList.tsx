import type { Source } from '../../types/api';
import { SourceCard } from './SourceCard';
import styles from './SourceList.module.css';

export function SourceList({ sources, activeIndex }: { sources: Source[]; activeIndex: number | null }) {
  if (!sources.length) return null;
  return (
    <div>
      <h2 className={styles.title}>Sources</h2>
      <ul className={styles.list}>
        {sources.map((source) => (
          <SourceCard key={source.index} source={source} active={source.index === activeIndex} />
        ))}
      </ul>
    </div>
  );
}
