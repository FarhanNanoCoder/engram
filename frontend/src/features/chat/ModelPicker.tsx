import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button/Button';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Select } from '../../components/ui/Field/Select';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import type { useModelSelection } from '../../hooks/useModelSelection';
import { useProviderCredentials } from '../../hooks/useProviderCredentials';
import type { ModelInfo, ModelProvider, ProviderId } from '../../types/api';
import styles from './ModelPicker.module.css';

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

function modelOption(provider: ModelProvider, model: ModelInfo) {
  const tags = [
    provider.id === 'openrouter' && model.free && 'free',
    model.context_length && `${compact.format(model.context_length)} ctx`,
  ].filter(Boolean);
  return (
    <option key={model.id} value={model.id}>
      {tags.length ? `${model.name} (${tags.join(', ')})` : model.name}
    </option>
  );
}

function modelOptions(provider: ModelProvider) {
  const free = provider.models.filter((model) => model.free);
  const paid = provider.models.filter((model) => !model.free);
  const render = (model: ModelInfo) => modelOption(provider, model);
  if (!free.length || !paid.length) return provider.models.map(render);
  return (
    <>
      <optgroup label="Free">{free.map(render)}</optgroup>
      <optgroup label="Paid">{paid.map(render)}</optgroup>
    </>
  );
}

function emptyHint(provider: ModelProvider) {
  if (!provider.available || provider.models.length) return null;
  if (provider.id !== 'ollama') return `No ${provider.label} models available.`;
  return (
    <>
      No local models — run <code>ollama pull {provider.default_model}</code>
    </>
  );
}

export function ModelPicker({
  catalog,
  current,
  setProvider,
  setModel,
}: ReturnType<typeof useModelSelection>) {
  const credentials = useProviderCredentials();
  if (catalog.isLoading) return <Spinner label="Loading models" />;
  if (!current) {
    return (
      <ErrorBanner error={catalog.error}>
        <Button onClick={() => catalog.refetch()}>Reload models</Button>
      </ErrorBanner>
    );
  }

  const { provider, model } = current;
  const providers = catalog.data!.providers;
  const unavailable = providers.filter((item) => !item.available);
  const hint = emptyHint(provider);
  const needsKey = (id: ProviderId) =>
    credentials.data?.some((item) => item.provider === id && !item.configured);

  return (
    <div className={styles.picker}>
      <div className={styles.selects}>
        <Select
          label="Provider"
          value={provider.id}
          title={provider.error ?? undefined}
          onChange={(event) => setProvider(event.target.value as ProviderId)}
        >
          {providers.map((item) => (
            <option
              key={item.id}
              value={item.id}
              disabled={!item.available}
              title={item.error ?? undefined}
            >
              {item.available ? item.label : `${item.label} (unavailable)`}
            </option>
          ))}
        </Select>
        <Select
          label="Model"
          value={model ?? ''}
          disabled={!model}
          onChange={(event) => setModel(event.target.value)}
        >
          {model ? modelOptions(provider) : <option value="">No models</option>}
        </Select>
      </div>
      {unavailable.map((item) => (
        <p key={item.id} className={styles.hint}>
          {item.label}:{' '}
          {needsKey(item.id) ? (
            <Link to="/settings">Add {item.label} key</Link>
          ) : (
            (item.error ?? 'unavailable')
          )}
        </p>
      ))}
      {hint && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}
