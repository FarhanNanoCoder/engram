import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCreateCustomModel } from '@/hooks/useCreateCustomModel';
import { useModelCatalog } from '@/hooks/useModelCatalog';

export function QuickPicks() {
  const { data, isLoading } = useModelCatalog('');
  const create = useCreateCustomModel();
  const picks = data?.filter((model) => model.free && model.supports_tools && !model.added).slice(0, 3);

  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-5 text-center">
      <div>
        <p className="font-medium">No models added yet</p>
        <p className="text-muted-foreground text-xs">
          Search with "Add model", or start with a free one that can use tools.
        </p>
      </div>
      {isLoading && <Skeleton className="h-8 w-64" role="status" aria-label="Loading suggestions" />}
      <div className="flex flex-wrap justify-center gap-2">
        {picks?.map((model) => (
          <Button
            key={model.id}
            variant="outline"
            size="sm"
            className="h-auto rounded-full py-1.5 whitespace-normal"
            disabled={create.isPending}
            onClick={() =>
              create.mutate(
                { provider: 'openrouter', model_id: model.id, display_name: null },
                { onError: (error) => toast.error(error.message) },
              )
            }
          >
            <Plus />
            {model.name}
          </Button>
        ))}
      </div>
    </div>
  );
}
