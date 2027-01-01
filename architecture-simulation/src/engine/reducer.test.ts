import assert from 'node:assert/strict';
import { scenarios } from '../scenarios/index.ts';
import { stateAt, usedTokens } from './reducer.ts';

const byId = (id: string) => scenarios.find((s) => s.id === id)!;
const stepOf = (id: string, step: string) => byId(id).steps.findIndex((s) => s.id === step);

// every step of every scenario replays: no update or delete of a missing row, ids unique
for (const scenario of scenarios) {
  assert.equal(new Set(scenario.steps.map((s) => s.id)).size, scenario.steps.length, `${scenario.id}: step ids`);
  scenario.steps.forEach((_, i) => stateAt(scenario, i));
}

const start = stateAt(byId('new-chat'), stepOf('new-chat', 'start'));
assert.equal(start.tables.conversations?.[0].change, 'insert');
assert.equal(start.tables.messages, undefined);

const saved = stateAt(byId('new-chat'), stepOf('new-chat', 'persist'));
assert.equal(saved.tables.messages?.length, 2);
assert.equal(saved.tables.tool_executions?.length, 1);
assert.equal(usedTokens(saved.context), 2323);

const titled = stateAt(byId('new-chat'), stepOf('new-chat', 'title-db'));
assert.deepEqual(titled.tables.conversations?.[0].changed, ['title']);

// over budget before fit(), under it after
assert.equal(usedTokens(stateAt(byId('resume'), stepOf('resume', 'toolend')).context), 6642);
assert.equal(usedTokens(stateAt(byId('resume'), stepOf('resume', 'fit')).context), 5987);

// the memory row moves to the next version and gains two vectors
const folded = stateAt(byId('memory-update'), byId('memory-update').steps.length - 1);
assert.equal(folded.tables.conversation_memory?.[0].values.version, 4);
assert.equal(folded.tables['qdrant messages']?.length, 4);

// answer_reset moves prose into the thinking block and drops the markup
const reset = stateAt(byId('edge-cases'), stepOf('edge-cases', 'reset')).chat;
assert.equal(reset.answer, '');
assert.deepEqual(reset.trace[0], { type: 'thinking', step: 1, text: 'Let me look that up.' });

const failed = stateAt(byId('ingest-failure'), stepOf('ingest-failure', 'fail'));
assert.equal(failed.tables.ingestion_jobs?.[0].values.retry_count, 1);
const done = stateAt(byId('ingest-failure'), byId('ingest-failure').steps.length - 1);
assert.equal(done.tables.documents?.[0].values.status, 'COMPLETED');
assert.equal(done.tables['qdrant points']?.length, 3);

const retried = stateAt(byId('retry'), byId('retry').steps.length - 1);
assert.equal(retried.tables.messages?.length, 6);

const artifacts = stateAt(byId('artifacts'), byId('artifacts').steps.length - 1);
assert.equal(artifacts.tables.artifacts?.[0].values.current_version, 2);
assert.deepEqual(artifacts.tables.artifact_versions?.map((r) => r.values.message_id), ['m2…', 'm4…']);
assert.equal(artifacts.chat.panel?.version, 2);

console.log('reducer: ok');
