import { Card } from '../../components/ui/Card/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { useModels } from '../../hooks/useModels';

export function LocalModelsCard() {
  const { data, error, isLoading } = useModels();
  const ollama = data?.providers.find((item) => item.id === 'ollama');

  return (
    <Card>
      <h2>Local models</h2>
      <div className="stack">
        <ErrorBanner error={error} />
        {isLoading && <Spinner label="Loading models" />}
        {ollama && (
          <>
            <div>
              Ollama <StatusBadge status={ollama.available ? 'Available' : 'Unavailable'} />
            </div>
            {ollama.error && <div className="error-text">{ollama.error}</div>}
            {ollama.models.length > 0 && (
              <ul>
                {ollama.models.map((model) => (
                  <li key={model.id}>
                    <code>{model.name}</code>
                  </li>
                ))}
              </ul>
            )}
            {ollama.available && !ollama.models.length && <div className="muted">No local models.</div>}
          </>
        )}
        <div className="muted">
          Add a model with <code>ollama pull &lt;model&gt;</code>
        </div>
      </div>
    </Card>
  );
}
