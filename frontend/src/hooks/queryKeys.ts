export const queryKeys = {
  documents: ['documents'] as const,
  jobs: ['jobs'] as const,
  conversations: ['conversations'] as const,
  conversation: (id: string) => ['conversation', id] as const,
  health: ['health'] as const,
  models: ['models'] as const,
  customModels: ['custom-models'] as const,
  modelCatalog: ['model-catalog'] as const,
  ollamaInspect: ['ollama-inspect'] as const,
  providerCredentials: ['provider-credentials'] as const,
  mcpServers: ['mcp-servers'] as const,
};
