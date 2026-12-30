import { ErrorBanner } from '@/components/ErrorBanner';
import { StatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useModels } from '@/hooks/useModels';

export function LocalModelsCard() {
  const { data, error, isLoading } = useModels();
  const ollama = data?.providers.find((item) => item.id === 'ollama');

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Local models</h2>
        </CardTitle>
        {ollama && (
          <CardAction className="flex items-center gap-2 text-sm">
            Ollama <StatusBadge status={ollama.available ? 'Available' : 'Unavailable'} />
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <ErrorBanner error={error} />
        {isLoading && <Skeleton className="h-6 w-60" role="status" aria-label="Loading models" />}
        {ollama?.error && <div className="text-destructive">{ollama.error}</div>}
        {ollama && ollama.models.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {ollama.models.map((model) => (
              <li key={model.id}>
                <Badge variant="outline" className="font-mono">
                  {model.name}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {ollama?.available && !ollama.models.length && <div className="text-muted-foreground">No local models.</div>}
        <div className="text-muted-foreground">
          Add a model with <code className="font-mono">ollama pull &lt;model&gt;</code>
        </div>
      </CardContent>
    </Card>
  );
}
