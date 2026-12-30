import { useHealth } from '../../../hooks/useHealth';
import type { Health } from '../../../types/api';
import styles from './HealthIndicator.module.css';

function describe(health: Health) {
  const isUp = (value: string | boolean) => value === true || value === 'ok' || value === 'up';
  const down = [
    !isUp(health.database) && 'database',
    !isUp(health.qdrant) && 'qdrant',
    health.ollama !== undefined && !isUp(health.ollama) && 'ollama',
  ].filter(Boolean);
  if (down.length) return { tone: styles.degraded, text: `Degraded: ${down.join(', ')}` };
  return { tone: styles.ok, text: 'All systems up' };
}

export function HealthIndicator() {
  const { data, isError } = useHealth();
  let state = { tone: '', text: 'Checking API' };
  if (isError) state = { tone: styles.down, text: 'API unreachable' };
  else if (data) state = describe(data);

  return (
    <div className={`${styles.health} ${state.tone}`} role="status">
      <span className={styles.dot} aria-hidden="true" />
      {state.text}
    </div>
  );
}
