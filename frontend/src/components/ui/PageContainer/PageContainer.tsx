import type { ReactNode } from 'react';
import styles from './PageContainer.module.css';

export function PageContainer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.page}>
      <h1>{title}</h1>
      <div className="stack">{children}</div>
    </div>
  );
}
