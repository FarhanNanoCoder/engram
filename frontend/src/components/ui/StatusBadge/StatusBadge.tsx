import styles from './StatusBadge.module.css';

const TONES: Record<string, string> = {
  COMPLETED: styles.success,
  PENDING: styles.warning,
  QUEUED: styles.warning,
  PROCESSING: styles.active,
  RUNNING: styles.active,
  FAILED: styles.danger,
  'Configured (saved)': styles.success,
  'Configured (env)': styles.success,
  'Not configured': styles.warning,
  Available: styles.success,
  Unavailable: styles.danger,
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`${styles.badge} ${TONES[status] ?? ''}`}>{status}</span>;
}
