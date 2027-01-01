import type { Scenario } from '../engine/types.ts';
import { CONVERSATION_ID as C, MODEL, sse } from './common.ts';

const Q = 'Any open tickets about refunds?';
const input = { query: 'refunds', state: 'open' };
const TOOL = 'mcp_tickets_search_issues';
const OUTPUT = '<tool_output source="mcp:tickets">\n#412 Refund webhook processed twice (open)\n#431 Partial refund total off by one cent (open)\n</tool_output>';
const ANSWER = 'Two are open: #412, a refund webhook processed twice, and #431, a partial refund that is off by one cent.';

export const mcp: Scenario = {
  id: 'mcp-tool',
  group: 'Tools',
  title: 'MCP tool call',
  blurb: 'mcp_<server>_<tool> with an OAuth bearer token',
  contextWindow: 32768,
  chat: [{ k: 'title', text: Q }],
  seed: [
    { op: 'insert', table: 'conversations', id: C, values: { id: C, title: Q } },
    {
      op: 'insert',
      table: 'mcp_servers',
      id: 's1',
      values: { id: 's1…', name: 'tickets', url: 'https://mcp.example.com/mcp', transport: 'streamable_http', enabled: true, status: 'connected', tools: [{ name: 'search_issues', description: 'Search issues', input_schema: '{...}' }], disabled_tools: [], last_checked_at: '09:00' },
    },
    { op: 'insert', table: 'mcp_oauth_entries', id: 'o1', values: { key: '…', server_id: 's1…', kind: 'tokens', value_encrypted: 'gAAAAAB… (Fernet)', expires_at: '10:45' } },
  ],
  steps: [
    {
      id: 'tools',
      phase: 'Prepare',
      title: 'The cached MCP tool joins the list',
      active: ['browser', 'api', 'postgres'],
      packet: { from: 'api', to: 'postgres', label: 'mcp_servers' },
      explain: 'You signed in to this server earlier (OAuth), so its status is connected. Tool names are read from mcp_servers.tools, with no network call. Only enabled and connected servers contribute.',
      payload: [{ title: 'Tool definition', body: { type: 'function', function: { name: TOOL, description: '[MCP: tickets] Search issues', parameters: { type: 'object', properties: { query: { type: 'string' }, state: { type: 'string' } } } } } }],
      context: { system: 383, tool_definitions: 1414, user_message: 8 },
      chat: [{ k: 'user', text: Q }],
    },
    {
      id: 'call',
      phase: 'Agent loop',
      title: `The model picks ${TOOL}`,
      active: ['agent', 'llm', 'browser'],
      packet: { from: 'llm', to: 'agent', label: 'tool_call' },
      explain: 'To the model it is just another tool. The step in the UI gets an MCP badge.',
      payload: [{ title: 'SSE', body: sse('tool_start', { id: 'call_m1', tool: TOOL, input, step: 0 }) }],
      context: { tool_calls: 20 },
      chat: [{ k: 'tool', id: 'call_m1', name: TOOL, input: 'refunds, open', badge: 'MCP' }],
    },
    {
      id: 'connect',
      phase: 'Tool run',
      title: 'Connect with a bearer token, tools/call, close',
      active: ['agent', 'mcp', 'postgres'],
      packet: { from: 'agent', to: 'mcp', label: 'Bearer token' },
      explain: 'Only now is a connection opened. The token is read from mcp_oauth_entries, decrypted and refreshed first if it is about to expire. A 401 that cannot be fixed by a refresh marks the server needs_auth. The whole call is limited to 30 s.',
      payload: [
        { title: 'HTTP', body: `POST https://mcp.example.com/mcp\nAuthorization: Bearer <access token>\n\n${JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'search_issues', arguments: input } }, null, 2)}` },
      ],
      db: [{ op: 'update', table: 'mcp_servers', id: 's1', values: { status: 'connected', last_checked_at: '10:41' } }],
    },
    {
      id: 'result',
      phase: 'Tool run',
      title: 'The result is wrapped as untrusted data',
      active: ['mcp', 'agent', 'browser'],
      packet: { from: 'mcp', to: 'agent', label: 'text result' },
      explain: 'Text parts are joined (cut at 8000 characters) and wrapped in <tool_output>, with look-alike tags escaped. MCP output cannot be cited, so there are no sources and retrieval time is 0.',
      payload: [{ title: 'ToolMessage', body: OUTPUT }, { title: 'SSE', body: sse('tool_end', { id: 'call_m1', tool: TOOL, status: 'completed', duration_ms: 640, error: null, summary: 'MCP: 92 chars', retrieved_chunks: 0 }) }],
      context: { tool_results: 44 },
      chat: [{ k: 'toolEnd', id: 'call_m1', label: 'MCP: 92 chars', ms: 640 }],
    },
    {
      id: 'answer',
      phase: 'Agent loop',
      title: 'LLM call 2 answers',
      active: ['agent', 'llm', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'answer deltas' },
      explain: 'The model reads the tool output and writes the answer.',
      payload: [{ title: 'SSE', body: sse('answer', { delta: ANSWER }) }],
      context: { completion: 30 },
      chat: [{ k: 'answer', delta: ANSWER }],
    },
    {
      id: 'persist',
      phase: 'Save',
      title: 'Saved like any tool run',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'postgres', label: 'commit' },
      explain: 'tool_executions stores the exposed name, the input and the first 200 characters of the output.',
      db: [
        { op: 'insert', table: 'messages', id: 'm1', values: { id: 'm1…', role: 'user', content: Q } },
        { op: 'insert', table: 'messages', id: 'm2', values: { id: 'm2…', role: 'assistant', content: ANSWER } },
        { op: 'insert', table: 'tool_executions', id: 't1', values: { tool_name: TOOL, input, output_summary: '#412 Refund webhook processed twice (open) #431 …', status: 'completed', duration_ms: 640 } },
      ],
      chat: [{ k: 'final', text: ANSWER }, { k: 'meta', text: `${MODEL} · no sources · retrieval 0 ms` }],
    },
  ],
};
