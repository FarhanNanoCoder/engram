import { AnimatePresence } from 'motion/react';
import type { CustomModelOut } from '@/types/api';
import { CustomModelRow } from './CustomModelRow';

export function CustomModelList({ label, models }: { label: string; models: CustomModelOut[] }) {
  return (
    <ul aria-label={label}>
      <AnimatePresence initial={false}>
        {models.map((model) => (
          <CustomModelRow key={model.id} model={model} />
        ))}
      </AnimatePresence>
    </ul>
  );
}
