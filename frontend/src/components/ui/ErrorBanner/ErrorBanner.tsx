import type { ReactNode } from 'react';
import styles from './ErrorBanner.module.css';

export function ErrorBanner({ error, children }: { error: Error | null; children?: ReactNode }) {
  if (!error) return null;
  return (
    <div className={styles.banner} role="alert">
      <span>{error.message}</span>
      {children}
    </div>
  );
}
