import type { McpServerCreate, McpServerOut, McpServerUpdate } from '../types/api';
import { postJson, request } from './client';

export const listMcpServers = () => request<McpServerOut[]>('/mcp/servers');

export const createMcpServer = (body: McpServerCreate) => postJson<McpServerOut>('/mcp/servers', body);

export const updateMcpServer = ({ id, ...body }: McpServerUpdate & { id: string }) =>
  request<McpServerOut>(`/mcp/servers/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

export const deleteMcpServer = (id: string) => request<void>(`/mcp/servers/${id}`, { method: 'DELETE' });

export const refreshMcpServer = (id: string) => postJson<McpServerOut>(`/mcp/servers/${id}/refresh`);

export const startMcpOAuth = (id: string) => postJson<{ authorization_url: string }>(`/mcp/servers/${id}/oauth/start`);

export const disconnectMcpOAuth = (id: string) => postJson<McpServerOut>(`/mcp/servers/${id}/oauth/disconnect`);
