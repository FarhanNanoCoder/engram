import type { SelectHTMLAttributes } from 'react';
import styles from './Field.module.css';

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options?: { value: string; label: string }[];
}

export function Select({ label, options, children, ...props }: Props) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <select className={styles.control} {...props}>
        {children}
        {options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
