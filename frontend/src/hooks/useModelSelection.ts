import { useState } from 'react';
import { resolveSelection, type SavedSelection } from '../features/chat/modelSelection';
import type { ProviderId } from '../types/api';
import { useModels } from './useModels';

const STORAGE_KEY = 'engram.model-selection';

function load(): SavedSelection {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function useModelSelection() {
  const catalog = useModels();
  const [saved, setSaved] = useState(load);
  const current = catalog.data && resolveSelection(catalog.data, saved);

  function save(next: SavedSelection) {
    setSaved(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  return {
    catalog,
    current,
    selection: current && { provider: current.provider.id, model: current.model },
    blocked: catalog.isLoading || (!!current && (!current.provider.available || !current.model)),
    setProvider: (provider: ProviderId) => save({ ...saved, provider }),
    setModel: (model: string) => {
      if (!current) return;
      const { id } = current.provider;
      save({ provider: id, models: { ...saved.models, [id]: model } });
    },
  };
}
