import type { HistoryMessage } from '../engine/types.ts';

/** One 24-message chat, shared by the resume and memory-update scenarios. Token counts are estimates. */
export const MEMORY_MODEL = 'qwen3:1.7b';

/** m17..m24, the messages not (yet) in thread memory: [id, role, text, tokens]. */
export const RECENT: [string, HistoryMessage['role'], string, number][] = [
  ['m17', 'user', 'And database migrations? Ours take up to 90 s.', 35],
  ['m18', 'assistant', 'They are not rolled back, so keep them backward compatible [2]. …', 620],
  ['m19', 'user', 'What is cached, and for how long?', 30],
  ['m20', 'assistant', 'JWKS keys for 10 minutes, user profiles for 5 [1][3]. …', 520],
  ['m21', 'user', 'How does the rate limiter work?', 45],
  ['m22', 'assistant', 'A token bucket in Redis, updated atomically by a Lua script [1]. …', 610],
  ['m23', 'user', 'Where is the access token validated?', 38],
  ['m24', 'assistant', 'Each service validates it itself in require_auth [1][2]. …', 560],
];

export const M1 = 'Security wants access tokens to live at most 20 minutes. Keep that in mind.';

export const FACTS_V3 = [
  { text: 'Security requirement: access tokens live at most 20 minutes', source_message_id: 'm1…' },
  { text: 'Releases are rolled back with `meridianctl rollback <service>`', source_message_id: 'm16…' },
];

export const MEMORY_V3 = {
  summary: 'Going through how Meridian is released and rolled back.',
  facts: FACTS_V3,
  decisions: ['Roll back by redeploying the previous image'],
  open_items: [] as string[],
  covers_until_message_id: 'm16…',
  version: 3,
  model: MEMORY_MODEL,
  edited_by_user: false,
};

export const point = (id: string, role: string) => ({
  op: 'insert' as const,
  table: 'qdrant messages' as const,
  id,
  values: { vector: '[1024 floats]', message_id: `${id}…`, role, chunk: 0 },
});
