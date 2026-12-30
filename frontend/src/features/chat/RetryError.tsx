import { Button } from '@/components/ui/button';

interface Props {
  detail?: string;
  disabled: boolean;
  onRetry: () => void;
}

export function RetryError({ detail, disabled, onRetry }: Props) {
  return (
    <div className="border-destructive/40 bg-destructive/10 flex items-center gap-3 rounded-lg border px-3 py-2 text-xs" role="alert">
      <p className="min-w-0 flex-1 wrap-anywhere">
        <strong>Retry failed — original kept.</strong> {detail}
      </p>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRetry}>
        Retry again
      </Button>
    </div>
  );
}
