import assert from 'node:assert/strict';
import type { ModelProvider, ModelsResponse, ProviderId } from '../../types/api';
import { resolveSelection, type SavedSelection } from './modelSelection.ts';

const provider = (id: ProviderId, ids: string[], available = true): ModelProvider => ({
  id,
  label: id,
  available,
  error: null,
  default_model: 'b',
  models: ids.map((model) => ({
    id: model,
    name: model,
    context_length: null,
    supports_tools: null,
    free: true,
    custom: false,
    display_name: null,
    supports_reasoning: null,
  })),
});

const catalog: ModelsResponse = {
  default_provider: 'ollama',
  providers: [provider('ollama', ['a', 'b', 'c']), provider('openrouter', ['x'], false)],
};

const pick = (saved: SavedSelection) => {
  const result = resolveSelection(catalog, saved);
  return [result?.provider.id, result?.model];
};

assert.deepEqual(pick({}), ['ollama', 'b']);
assert.deepEqual(pick({ models: { ollama: 'c' } }), ['ollama', 'c']);
assert.deepEqual(pick({ models: { ollama: 'gone' } }), ['ollama', 'b']);
assert.deepEqual(pick({ provider: 'openrouter' }), ['openrouter', 'x']);
