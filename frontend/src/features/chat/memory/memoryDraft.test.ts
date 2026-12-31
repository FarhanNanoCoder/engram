import assert from 'node:assert/strict';
import type { ThreadMemory } from '../../../types/api';
import { cleanDraft, isChanged } from './memoryDraft.ts';

const memory: ThreadMemory = {
  summary: 'Budget talk',
  facts: [{ text: 'Budget is 30k', source_message_id: 'm1' }],
  decisions: ['Use Postgres'],
  open: [],
  covers_until_message_id: 'm4',
  version: 2,
  model: 'qwen3:1.7b',
  edited_by_user: false,
  updated_at: '2026-01-01T00:00:00Z',
};

// Only the four editable fields are sent.
assert.deepEqual(Object.keys(cleanDraft(memory)), ['summary', 'facts', 'decisions', 'open']);
// Blank rows and stray whitespace are neither saved nor counted as a change.
const padded = {
  ...memory,
  summary: ' Budget talk\n',
  facts: [...memory.facts, { text: '  ', source_message_id: null }],
  open: [''],
};
assert.deepEqual(cleanDraft(padded), cleanDraft(memory));
assert.equal(isChanged(memory, padded), false);
// An edited fact keeps its source message.
const edited = { ...memory, facts: [{ text: 'Budget is 40k ', source_message_id: 'm1' }] };
assert.deepEqual(cleanDraft(edited).facts, [{ text: 'Budget is 40k', source_message_id: 'm1' }]);
assert.equal(isChanged(memory, edited), true);
assert.equal(isChanged(memory, { ...memory, decisions: [] }), true);
