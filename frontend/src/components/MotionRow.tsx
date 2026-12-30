import { motion } from 'motion/react';
import { TableRow } from '@/components/ui/table';

const Row = motion.create(TableRow);

export function MotionRow(props: React.ComponentProps<typeof Row>) {
  return <Row initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} {...props} />;
}
