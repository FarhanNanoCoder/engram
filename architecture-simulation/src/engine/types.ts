export type NodeId = 'browser' | 'api' | 'agent' | 'llm' | 'embedder' | 'qdrant' | 'postgres' | 'worker' | 'mcp';

export type TableName =
  | 'conversations'
  | 'messages'
  | 'tool_executions'
  | 'documents'
  | 'ingestion_jobs'
  | 'document_chunks'
  | 'mcp_servers'
  | 'mcp_oauth_entries'
  | 'conversation_memory'
  | 'artifacts'
  | 'artifact_versions'
  | 'qdrant points'
  | 'qdrant messages';

export type Values = Record<string, unknown>;

export type Mutation =
  | { op: 'insert' | 'update'; table: TableName; id: string; values: Values }
  | { op: 'delete'; table: TableName; id: string };

export const SEGMENTS = [
  'system',
  'tool_definitions',
  'memory',
  'recalled',
  'history',
  'artifacts',
  'user_message',
  'tool_calls',
  'tool_results',
  'completion',
] as const;
export type Segment = (typeof SEGMENTS)[number];
export type Breakdown = Record<Segment, number>;

export interface SourceChip {
  n: number;
  location: string;
  score: number;
}

export interface HistoryMessage {
  role: 'user' | 'assistant';
  text: string;
  state?: 'not_sent' | 'dropped';
}

export interface DocView {
  name: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  stage?: string | null;
  note?: string;
  error?: string | null;
  chunkCount?: number;
  /** how many chunks of the sample file have been cut / embedded */
  cut?: number;
  embedded?: number;
}

export type ChatOp =
  | { k: 'user'; text: string }
  | { k: 'status'; text: string }
  | { k: 'think'; step: number; delta: string }
  | { k: 'tool'; id: string; name: string; input: string; badge?: string }
  | { k: 'toolEnd'; id: string; failed?: boolean; label: string; ms: number }
  | { k: 'answer'; delta: string }
  | { k: 'reset' }
  | { k: 'final'; text: string }
  | { k: 'sources'; items: SourceChip[] }
  | { k: 'meta'; text: string }
  | { k: 'title'; text: string }
  | { k: 'history'; messages: HistoryMessage[] }
  | { k: 'card'; title: string; sub: string }
  | { k: 'panel'; title: string; version: number; lines: string[] }
  | { k: 'clearReply' }
  | { k: 'doc'; patch: Partial<DocView> };

export interface Payload {
  title: string;
  /** strings are shown as they are, anything else as pretty JSON */
  body: unknown;
}

export interface Step {
  id: string;
  phase: string;
  title: string;
  active: NodeId[];
  packet?: { from: NodeId; to: NodeId; label: string };
  explain: string;
  payload?: Payload[];
  db?: Mutation[];
  /** absolute token counts of the segments that changed */
  context?: Partial<Breakdown>;
  chat?: ChatOp[];
}

export type InspectorTab = 'Payload' | 'Database' | 'Context window';

export interface Scenario {
  id: string;
  group: 'Chat' | 'Ingestion' | 'Tools';
  title: string;
  blurb: string;
  /** scenarios sharing a variantOf are one picker card with a toggle */
  variantOf?: string;
  variantLabel?: string;
  contextWindow?: number;
  /** inspector tab opened first */
  tab?: InspectorTab;
  seed?: Mutation[];
  chat?: ChatOp[];
  steps: Step[];
}
