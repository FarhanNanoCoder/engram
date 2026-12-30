import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState title="Page not found" icon={Compass}>
      <Link to="/" className="text-link underline underline-offset-4">
        Back to chat
      </Link>
    </EmptyState>
  );
}
