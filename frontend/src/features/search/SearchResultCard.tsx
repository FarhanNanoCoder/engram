import { Card } from '../../components/ui/Card/Card';
import { formatScore } from '../../lib/format';
import type { SearchResult } from '../../types/api';
import styles from './SearchResultCard.module.css';

export function SearchResultCard({ result }: { result: SearchResult }) {
  return (
    <Card className={styles.card}>
      <div className={styles.header}>
        <strong>{result.document_name}</strong>
        <span className={styles.score}>
          <meter min={0} max={1} value={result.score} aria-label="Relevance score" />
          {formatScore(result.score)}
        </span>
      </div>
      <code className="muted">
        {result.file_path}:{result.start_line}-{result.end_line} · {result.chunk_type}
      </code>
      <pre className={styles.content}>{result.content}</pre>
    </Card>
  );
}
