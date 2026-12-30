import { ExternalLink } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomModels } from '@/hooks/useCustomModels';
import { useProviderCredentials } from '@/hooks/useProviderCredentials';
import { AddModelForm } from './AddModelForm';
import { CustomModelRow } from './CustomModelRow';

export function CustomModelsCard() {
  const { data, error, isLoading } = useCustomModels();
  const credential = useProviderCredentials().data?.find((item) => item.provider === 'openrouter');

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>OpenRouter models</h2>
        </CardTitle>
        <CardDescription>Added models appear first in the chat model picker.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {credential?.configured && <AddModelForm />}
        {credential && !credential.configured && (
          <p className="text-muted-foreground bg-muted/50 rounded-lg border border-dashed p-3">
            Adding models needs an OpenRouter API key.{' '}
            <a href="#openrouter-key" className="text-link underline underline-offset-4">
              Add a key
            </a>
          </p>
        )}
        <ErrorBanner error={error} />
        {isLoading && <Skeleton className="h-12" role="status" aria-label="Loading added models" />}
        {data?.length === 0 && <p className="text-muted-foreground">No models added yet.</p>}
        <ul aria-label="Added models">
          <AnimatePresence initial={false}>
            {data?.map((model) => (
              <CustomModelRow key={model.id} model={model} />
            ))}
          </AnimatePresence>
        </ul>
        <a
          href="https://openrouter.ai/models"
          target="_blank"
          rel="noreferrer"
          className="text-link inline-flex items-center gap-1.5 self-start underline underline-offset-4"
        >
          Browse models on OpenRouter
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </CardContent>
    </Card>
  );
}
