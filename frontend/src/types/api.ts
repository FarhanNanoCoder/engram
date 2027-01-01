export type SourceType = 'pdf' | 'markdown' | 'text' | 'code' | 'github';
export type DocumentStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
export type JobStage = 'validating' | 'extracting' | 'chunking' | 'embedding' | 'indexing' | 'finalizing';
export type ChunkType = 'section' | 'function' | 'class' | 'code' | 'text';

export interface Health {
  status: string;
  database: string | boolean;
  qdrant: string | boolean;
  ollama?: string | boolean;
}

export interface JobOut {
  id: string;
  document_id: string;
  status: JobStatus;
  stage: JobStage | null;
  retry_count: number;
  max_retries: number;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface DocumentOut {
  id: string;
  name: string;
  source_type: SourceType;
  source_ref: string;
  content_hash: string;
  status: DocumentStatus;
  chunk_count: number;
  error_message: string | null;
  meta: Record<string, unknown> & { truncated?: boolean; files_indexed?: number; files_total?: number };
  created_at: string;
  updated_at: string;
  ingested_at: string | null;
  latest_job: JobOut | null;
}

export interface UploadResponse {
  document: DocumentOut;
  job: JobOut | null;
  duplicate: boolean;
}

export interface GithubRequest {
  url: string;
  branch: string | null;
}

export interface SearchRequest {
  query: string;
  top_k?: number;
  score_threshold?: number;
  document_id?: string;
  repository_id?: string;
  source_type?: SourceType;
  chunk_type?: ChunkType;
}

export interface SearchResult {
  chunk_id: string;
  document_id: string;
  document_name: string;
  source_type: SourceType;
  file_path: string;
  start_line: number;
  end_line: number;
  chunk_type: ChunkType;
  content: string;
  score: number;
}

export interface SearchResponse {
  results: SearchResult[];
  count: number;
  latency_ms: number;
}

export type ProviderId = 'ollama' | 'openrouter';

export interface ModelInfo {
  id: string;
  name: string;
  context_length: number | null;
  supports_tools: boolean | null;
  free: boolean;
  custom: boolean;
  display_name: string | null;
  supports_reasoning: boolean | null;
}

export interface CustomModelOut {
  id: string;
  provider: ProviderId;
  model_id: string;
  display_name: string | null;
  context_length: number | null;
  supports_tools: boolean | null;
  supports_reasoning: boolean | null;
  free: boolean;
  created_at: string;
  status: 'ready' | 'pulling' | 'error';
  pull_progress: number | null;
  pull_error: string | null;
  size_bytes: number | null;
  parameters: string | null;
  quantization: string | null;
}

export interface CatalogModelOut {
  id: string;
  name: string;
  description: string;
  context_length: number | null;
  supports_tools: boolean;
  supports_reasoning: boolean;
  free: boolean;
  added: boolean;
}

export interface OllamaModelInfo {
  name: string;
  installed: boolean;
  available: boolean;
  size_bytes: number | null;
  parameters: string | null;
  quantization: string | null;
  family: string | null;
  context_length: number | null;
  capabilities: string[] | null;
  fit: 'good' | 'tight' | 'too_large' | 'unknown';
  fit_reason: string;
  host_memory_gb: number | null;
}

export interface ModelProvider {
  id: ProviderId;
  label: string;
  available: boolean;
  error: string | null;
  default_model: string;
  models: ModelInfo[];
}

export interface ModelsResponse {
  default_provider: ProviderId;
  providers: ModelProvider[];
  embedding_model?: string;
}

export interface ChatRequest {
  conversation_id?: string;
  /** Omitted when retrying. */
  message?: string;
  /** Assistant message to regenerate in place. */
  retry_message_id?: string;
  repository_id?: string;
  document_id?: string;
  provider?: ProviderId;
  model?: string;
}

export interface Source {
  index: number;
  document_id: string;
  document: string;
  location: string;
  start_line: number;
  end_line: number;
  relevance_score: number;
  snippet: string;
}

export interface ToolExecutionInfo {
  tool: string;
  status: string;
  duration_ms: number;
  input: Record<string, unknown>;
  error: string | null;
}

// duration_ms is null (and startedAt set, client only) while the item is still running.
export type TraceItem =
  | { type: 'thinking'; step: number; text: string; duration_ms: number | null; startedAt?: number }
  | {
      type: 'tool';
      id: string;
      tool: string;
      status: 'running' | 'completed' | 'failed';
      duration_ms: number | null;
      startedAt?: number;
      input: Record<string, unknown>;
      error: string | null;
      summary: string | null;
    };

export type ArtifactType = 'html' | 'svg' | 'mermaid' | 'markdown' | 'code';

/** One version of an artifact, as named by the stream and by a message's meta. */
export interface ArtifactRef {
  artifact_id: string;
  version: number;
  title: string;
  type: ArtifactType;
  language: string | null;
  action: 'created' | 'updated';
}

export interface ArtifactDetail {
  id: string;
  conversation_id: string;
  conversation_title: string | null;
  message_id: string | null;
  title: string;
  type: ArtifactType;
  language: string | null;
  version: number;
  size_bytes: number;
  created_at: string;
  updated_at: string;
  content: string;
  versions: { version: number; created_at: string; message_id: string | null }[];
}

export type StreamEvent =
  | { type: 'artifact'; artifact: ArtifactRef }
  | { type: 'start'; conversation_id: string; provider: ProviderId; model: string; created: boolean; retry_message_id?: string | null }
  | { type: 'thinking'; step: number; delta: string }
  | { type: 'tool_start'; id: string; tool: string; input: Record<string, unknown>; step: number }
  | {
      type: 'tool_end';
      id: string;
      tool: string;
      status: 'completed' | 'failed';
      duration_ms: number;
      error: string | null;
      summary: string | null;
      retrieved_chunks: number;
    }
  | { type: 'answer'; delta: string }
  | { type: 'answer_reset' }
  | { type: 'done'; response: ChatResponse }
  | { type: 'error'; detail: string; status: number };

export interface ContextBreakdown {
  system: number;
  tool_definitions?: number;
  history: number;
  user_message: number;
  tool_calls: number;
  tool_results: number;
  completion: number;
  memory?: number;
  recalled?: number;
  artifacts?: number;
}

export interface ContextUsage {
  context_window: number | null;
  used_tokens: number;
  breakdown: ContextBreakdown;
  history_messages_included: number;
  history_messages_total: number;
  memory_window: number;
  retrieved_chunks: number;
  estimated: boolean;
  memory_version?: number | null;
  recalled_messages?: number;
}

export interface ChatMetadata {
  model: string;
  provider?: string;
  retrieval_count: number;
  tool_calls: string[];
  latency_ms: number;
  llm_latency_ms: number;
  retrieval_latency_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  iterations: number;
  context?: ContextUsage | null;
}

export interface ChatResponse {
  conversation_id: string;
  message_id: string;
  answer: string;
  sources: Source[];
  tool_executions: ToolExecutionInfo[];
  metadata: ChatMetadata;
  trace: TraceItem[];
  stopped: boolean;
}

export interface ConversationOut {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssistantMeta {
  sources?: Source[];
  tool_executions?: ToolExecutionInfo[];
  metadata?: ChatMetadata;
  trace?: TraceItem[];
  stopped?: boolean;
  artifacts?: ArtifactRef[];
}

export interface MessageOut {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  meta: AssistantMeta | null;
  created_at: string;
}

export interface ToolExecutionOut {
  id: string;
  message_id: string | null;
  tool_name: string;
  input: Record<string, unknown>;
  output_summary: string | null;
  status: string;
  error: string | null;
  duration_ms: number;
  created_at: string;
}

export interface ConversationDetail extends ConversationOut {
  messages: MessageOut[];
  tool_executions: ToolExecutionOut[];
}

export interface ProviderCredentialOut {
  provider: ProviderId;
  configured: boolean;
  source: 'database' | 'env' | null;
  api_key_preview: string | null;
  updated_at: string | null;
}

export type McpTransport = 'streamable_http' | 'sse';
export type McpStatus = 'unknown' | 'connected' | 'error' | 'needs_auth';

export interface McpToolOut {
  name: string;
  description: string | null;
  input_schema: Record<string, unknown>;
  enabled: boolean;
  exposed_name: string;
}

export interface McpServerOut {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  enabled: boolean;
  status: McpStatus;
  last_error: string | null;
  last_checked_at: string | null;
  auth_type: 'none' | 'header' | 'oauth';
  header_names: string[];
  tools: McpToolOut[];
  created_at: string;
  updated_at: string;
}

export interface McpServerCreate {
  name: string;
  url: string;
  transport: McpTransport;
  headers?: Record<string, string>;
  enabled: boolean;
}

export type McpServerUpdate = Partial<McpServerCreate> & { disabled_tools?: string[] };

export interface ModelChoice {
  provider: ProviderId;
  model: string;
}

export interface BackgroundModels {
  title: ModelChoice;
  memory: ModelChoice;
}

export interface MemoryFact {
  text: string;
  source_message_id: string | null;
}

export interface ThreadMemoryUpdate {
  summary: string;
  facts: MemoryFact[];
  decisions: string[];
  open: string[];
}

export interface ThreadMemory extends ThreadMemoryUpdate {
  covers_until_message_id: string | null;
  version: number;
  model: string;
  edited_by_user: boolean;
  updated_at: string;
}
