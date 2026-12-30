import { useState } from 'react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomModels } from '@/hooks/useCustomModels';
import { AddModelPopover } from './AddModelPopover';
import { CustomModelList } from './CustomModelList';
import { ExactIdForm } from './ExactIdForm';
import { QuickPicks } from './QuickPicks';

export function OpenRouterModels() {
  const { data, error, isLoading } = useCustomModels();
  const models = data?.filter((model) => model.provider === 'openrouter');
  const [exact, setExact] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Your models</h3>
          <p className="text-muted-foreground text-xs">These appear first in the chat model picker.</p>
        </div>
        <AddModelPopover />
      </div>
      <Button
        variant="link"
        size="sm"
        className="text-link h-auto self-start p-0"
        aria-expanded={exact}
        onClick={() => setExact(!exact)}
      >
        {exact ? 'Hide exact ID field' : 'Enter an exact ID'}
      </Button>
      {exact && <ExactIdForm />}
      <ErrorBanner error={error} />
      {isLoading && <Skeleton className="h-14" role="status" aria-label="Loading added models" />}
      {models?.length === 0 && <QuickPicks />}
      {models && <CustomModelList label="Added OpenRouter models" models={models} />}
    </div>
  );
}
