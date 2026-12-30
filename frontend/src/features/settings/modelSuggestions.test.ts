import assert from 'node:assert/strict';
import { suggestedIds } from './modelSuggestions.ts';

assert.deepEqual(suggestedIds('Model not found on OpenRouter'), []);
assert.deepEqual(suggestedIds('Model not found on OpenRouter. Did you mean: a/b-1.5:free, c/d?'), [
  'a/b-1.5:free',
  'c/d',
]);
