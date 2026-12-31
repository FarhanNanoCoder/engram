import type { Scenario } from '../engine/types.ts';
import { CONVERSATION_ID as C, EMBED_MODEL } from './common.ts';
import { FACTS_V3, MEMORY_MODEL, MEMORY_V3, RECENT, point } from './thread.ts';

const text = (id: string) => RECENT.find((m) => m[0] === id)![2];
const NEW_FACT = { text: `user: ${text('m17')}`, source_message_id: 'm17…' };
const REPLY = {
  summary: 'Release and rollback of Meridian, including what happens to database migrations.',
  facts: [
    ...FACTS_V3.map((f, i) => ({ text: f.text, source: `m${i + 1}` })),
    { text: 'Keep migrations backward compatible and test them first', source: 'm4' },
  ],
  decisions: [...MEMORY_V3.decisions, 'Keep database migrations backward compatible'],
  open: [],
};

export const memoryUpdate: Scenario = {
  id: 'memory-update',
  group: 'Chat',
  title: 'Thread memory update (after the answer)',
  blurb: 'Messages leave the tail: index, summarize, filter facts, check values, save version 4',
  tab: 'Database',
  seed: [
    { op: 'insert', table: 'conversations', id: C, values: { id: C, title: 'Release and Auth Questions' } },
    ...RECENT.filter(([id]) => ['m17', 'm18', 'm23', 'm24'].includes(id)).map(([id, role, content]) => ({
      op: 'insert' as const,
      table: 'messages' as const,
      id,
      values: { id: `${id}…`, conversation_id: C, role, content },
    })),
    { op: 'insert', table: 'conversation_memory', id: C, values: { conversation_id: C, ...MEMORY_V3 } },
    point('m1', 'user'),
    point('m16', 'assistant'),
  ],
  chat: [
    { k: 'title', text: 'Release and Auth Questions' },
    { k: 'history', messages: [{ role: 'user', text: 'm1 … m16 (in thread memory)', state: 'not_sent' }, ...RECENT.map(([, role, content]) => ({ role, text: content }))] },
  ],
  steps: [
    {
      id: 'saved',
      phase: 'After the answer',
      title: 'The answer is saved; a background task starts',
      active: ['browser', 'api'],
      packet: { from: 'api', to: 'browser', label: 'event: done' },
      explain: 'm23 and m24 were just committed and done is already sent, so nobody waits for this. Every saved turn schedules a memory update (not a stopped one). One lock per chat keeps two updates from running together.',
      payload: [{ title: 'Call', body: 'schedule_memory_update(conversation_id, input_budget=6144)' }],
    },
    {
      id: 'select',
      phase: 'After the answer',
      title: 'What left the tail?',
      active: ['api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: 'messages + memory' },
      explain: 'The tail gets 30% of the 6144 input budget, 1843 tokens: m19 to m24 (1803). Memory covers up to m16, so m17 and m18 are the fresh ones. If nothing had left the tail, the task would stop here.',
      payload: [{ title: 'Plan', body: { tail: 'm19 … m24', covered: 'm1 … m16', fresh: ['m17', 'm18'], rebuild: '(3 + 1) % 5 != 0, so no' } }],
    },
    {
      id: 'embed',
      phase: 'Index',
      title: 'Embed the messages that left',
      active: ['api', 'embedder'],
      packet: { from: 'api', to: 'embedder', label: 'm17, m18' },
      explain: 'Messages under 20 characters ("ok", "thanks") are skipped. Long ones are cut into pieces of 3000 characters.',
      payload: [{ title: 'Embedding request', body: { model: EMBED_MODEL, input: [text('m17'), text('m18')] } }],
    },
    {
      id: 'index',
      phase: 'Index',
      title: 'Qdrant gets vectors and ids, no text',
      active: ['api', 'qdrant'],
      packet: { from: 'api', to: 'qdrant', label: 'upsert 2 points' },
      explain: 'The collection is conversation_messages: int8 quantized, on disk. The payload has no text, because Postgres already has it.',
      payload: [{ title: 'Point payload', body: { conversation_id: C, message_id: 'm17…', role: 'user', created_at: '…', chunk: 0 } }],
      db: [point('m17', 'user'), point('m18', 'assistant')],
    },
    {
      id: 'model',
      phase: 'Summarize',
      title: 'Ask the memory model to merge',
      active: ['api', 'llm'],
      packet: { from: 'api', to: 'llm', label: 'previous memory + m17, m18' },
      explain: 'A small model, chosen in Settings (local by default). Only the new messages are sent, with the previous memory. Refs like [m3] stand in for long ids. A backlog is split into batches of about 4000 tokens. num_ctx is at least 8192 (about 2.4 GB loaded) and grows up to 32768 (5.2 GB) for large inputs.',
      payload: [
        {
          title: 'POST /api/chat (Ollama native)',
          body: { model: MEMORY_MODEL, format: 'json', stream: false, think: false, keep_alive: '30s', options: { num_ctx: 8192, temperature: 0.1 }, messages: [{ role: 'system', content: 'You maintain the memory of one chat. Merge ... facts: append-only ... keep names ...' }, { role: 'user', content: `Previous memory: {...}\n\nNew messages:\n[m3] user: ${text('m17')}\n[m4] assistant: ${text('m18')}` }] },
        },
      ],
    },
    {
      id: 'reply',
      phase: 'Summarize',
      title: 'The reply drops a value and adds advice',
      active: ['llm', 'api'],
      packet: { from: 'llm', to: 'api', label: 'JSON memory' },
      explain: 'Small models lose details and copy advice. This one forgot that migrations take up to 90 s, and turned a tip from the answer (m4) into a fact.',
      payload: [{ title: 'Model reply', body: REPLY }],
    },
    {
      id: 'filter',
      phase: 'Check',
      title: 'Fact filter drops the advice',
      active: ['api'],
      explain: 'Plain code drops facts over 200 characters, and facts from an assistant message that hold no value or decision word. Near-identical facts are merged and at most 60 are kept, yours first. Facts you edited always stay.',
      payload: [{ title: 'Dropped', body: { ...REPLY.facts.at(-1), why: 'from an assistant message, no value, no decision word' } }],
    },
    {
      id: 'check',
      phase: 'Check',
      title: 'Code check appends what is missing',
      active: ['api'],
      explain: 'Plain code takes numbers, ids, paths, URLs, quoted strings and code spans from the fresh messages, and from your messages also names and entities (my name is, CamelCase, snake_case). "90" is nowhere in the new memory, so its line is appended as a fact, word for word.',
      payload: [{ title: 'Appended fact', body: NEW_FACT }],
    },
    {
      id: 'upsert',
      phase: 'Save',
      title: 'conversation_memory: version 3 to 4',
      active: ['api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: 'lock chat, update row' },
      explain: 'The chat row is locked and the result is merged into the memory as it is now, so an edit you made meanwhile is kept (a save of yours over an older version gets a 409; Reload keeps your draft). There is one row per chat. The next version, 5, will be rebuilt from the original messages.',
      db: [
        {
          op: 'update',
          table: 'conversation_memory',
          id: C,
          values: { summary: REPLY.summary, facts: [...FACTS_V3, NEW_FACT], decisions: REPLY.decisions, covers_until_message_id: 'm18…', version: 4 },
        },
      ],
    },
    {
      id: 'next',
      phase: 'Next turn',
      title: 'The next question sends less',
      active: ['api'],
      explain: 'The next turn sends memory version 4, then only the tail. m17 and m18 come back word for word if a question matches them. Had the model failed, covers_until would stay at m16: m17 and m18 would still be sent verbatim (at most 40 pending messages) and the next turn would retry.',
    },
  ],
};
