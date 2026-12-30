import { Button } from '../../../components/ui/Button/Button';
import styles from './ContextToggle.module.css';

interface Props {
  open: boolean;
  controls: string;
  onToggle: () => void;
}

export function ContextToggle({ open, controls, onToggle }: Props) {
  return (
    <Button className={styles.toggle} aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M15 4v16" />
      </svg>
      Context
    </Button>
  );
}
