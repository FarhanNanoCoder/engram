export const ARTIFACT_TYPES = ['html', 'svg', 'mermaid', 'markdown', 'code'] as const;
export const SORTS = ['updated', 'created', 'title'] as const;
export const PAGE_SIZE = 50;

export interface ArtifactFilters {
  q: string;
  type: (typeof ARTIFACT_TYPES)[number] | '';
  chat: string;
  sort: (typeof SORTS)[number];
}

const oneOf = <T extends string>(options: readonly T[], value: string | null) =>
  options.find((option) => option === value);

export function readFilters(params: URLSearchParams): ArtifactFilters {
  return {
    q: params.get('q') ?? '',
    type: oneOf(ARTIFACT_TYPES, params.get('type')) ?? '',
    chat: params.get('chat') ?? '',
    sort: oneOf(SORTS, params.get('sort')) ?? 'updated',
  };
}

/** Defaults are left out, so an unfiltered library has a bare URL. */
export function writeFilters({ q, type, chat, sort }: ArtifactFilters) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (type) params.set('type', type);
  if (chat) params.set('chat', chat);
  if (sort !== 'updated') params.set('sort', sort);
  return params;
}

export function listQuery({ q, type, chat, sort }: ArtifactFilters, offset: number) {
  const params = new URLSearchParams({ sort, limit: String(PAGE_SIZE), offset: String(offset) });
  if (q.trim()) params.set('q', q.trim());
  if (type) params.set('type', type);
  if (chat) params.set('conversation_id', chat);
  return params.toString();
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
