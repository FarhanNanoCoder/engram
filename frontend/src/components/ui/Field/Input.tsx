import type { InputHTMLAttributes } from 'react';
import styles from './Field.module.css';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

export function Input({ label, ...props }: Props) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input className={styles.control} {...props} />
    </label>
  );
}
