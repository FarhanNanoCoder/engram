import type { Scenario } from '../engine/types.ts';
import { CONVERSATION_ID as C, MODEL, sse } from './common.ts';

const Q = 'How are refunds reconciled?';
const PROSE = 'Let me look that up.\n';
const MARKUP = '<tool_call>{"name": "search_documentation", "arguments": {"query": "refund reconciliation"}}</tool_call>';
const input = { query: 'refund reconciliation' };
const ANSWER = 'A nightly job compares the ledger with the processor settlement report and opens a ticket for any difference over one cent [1]. The docs do not say who closes the ticket.';
const end = (id: string, label: string, ms: number, chunks: number) =>
  sse('tool_end', { id, tool: 'search_documentation', status: 'completed', duration_ms: ms, error: null, summary: label, retrieved_chunks: chunks });

export const edgeCases: Scenario = {
  id: 'edge-cases',
  group: 'Chat',
  title: 'Model misbehaving',
  blurb: 'Tool call as text, answer_reset, duplicate search, iteration cap',
  contextWindow: 32768,
  chat: [{ k: 'title', text: Q }],
  seed: [{ op: 'insert', table: 'conversations', id: C, values: { id: C, title: Q } }],
  steps: [
    {
      id: 'send',
      phase: 'Prepare',
      title: 'A small model that writes tool calls as text',
      active: ['browser', 'api', 'agent'],
      packet: { from: 'browser', to: 'api', label: Q },
      explain: 'Some models (Qwen3-Coder, Hermes, Nemotron) sometimes write the tool call as plain text instead of calling it. The loop allows at most 5 LLM calls with tools.',
      context: { system: 383, tool_definitions: 1341, user_message: 6 },
      chat: [{ k: 'user', text: Q }],
    },
    {
      id: 'leak',
      phase: 'Call 1 of 5',
      title: 'Markup leaks into the answer stream',
      active: ['llm', 'agent', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'event: answer' },
      explain: 'While it is streaming, the backend cannot know yet that this is a tool call, so it reaches the screen as answer text.',
      payload: [{ title: 'SSE', body: sse('answer', { delta: PROSE + MARKUP }) }],
      chat: [{ k: 'answer', delta: PROSE + MARKUP }],
    },
    {
      id: 'reset',
      phase: 'Call 1 of 5',
      title: 'Parsed into a real call, answer_reset',
      active: ['agent', 'browser'],
      packet: { from: 'agent', to: 'browser', label: 'event: answer_reset' },
      explain: 'parse_tool_calls only accepts names of tools that are really offered (markup inside code blocks is ignored). answer_reset tells the UI "that was not the answer": the prose moves into the thinking block and the markup disappears.',
      payload: [
        { title: 'SSE', body: sse('answer_reset', {}) },
        { title: 'Parsed call', body: { name: 'search_documentation', args: input, id: '4be81c02f' } },
        { title: 'SSE', body: sse('tool_start', { id: '4be81c02f', tool: 'search_documentation', input, step: 1 }) },
      ],
      chat: [{ k: 'reset' }, { k: 'tool', id: '4be81c02f', name: 'search_documentation', input: input.query }],
      context: { tool_calls: 14 },
    },
    {
      id: 'search1',
      phase: 'Call 1 of 5',
      title: 'The search runs normally',
      active: ['agent', 'embedder', 'qdrant'],
      packet: { from: 'agent', to: 'qdrant', label: 'embed, search' },
      explain: 'From here it is a normal tool run.',
      payload: [{ title: 'SSE', body: end('4be81c02f', '2 chunks from 1 documents', 401, 2) }],
      context: { tool_results: 190 },
      chat: [{ k: 'toolEnd', id: '4be81c02f', label: '2 chunks from 1 documents', ms: 401 }],
    },
    {
      id: 'dup',
      phase: 'Call 2 of 5',
      title: 'Same search again: not run twice',
      active: ['llm', 'agent'],
      packet: { from: 'llm', to: 'agent', label: 'same query' },
      explain: 'An identical search (same words, ignoring case and spacing) is not executed again. The model is told it already has the results.',
      payload: [{ title: 'ToolMessage', body: 'Already searched for this — results are above. Use them or try a different query.' }],
      context: { tool_calls: 28, tool_results: 207 },
      chat: [
        { k: 'tool', id: 'd2', name: 'search_documentation', input: 'Refund  Reconciliation' },
        { k: 'toolEnd', id: 'd2', label: 'duplicate query', ms: 0 },
      ],
    },
    {
      id: 'more',
      phase: 'Calls 3 and 4 of 5',
      title: 'Two more searches',
      active: ['llm', 'agent', 'qdrant'],
      packet: { from: 'agent', to: 'qdrant', label: 'new queries' },
      explain: 'Different queries do run. Each result is added to the context, matched to its request by the call id.',
      context: { tool_calls: 56, tool_results: 610 },
      chat: [
        { k: 'tool', id: 'd3', name: 'search_documentation', input: 'ledger settlement report' },
        { k: 'toolEnd', id: 'd3', label: '3 chunks from 1 documents', ms: 355 },
        { k: 'tool', id: 'd4', name: 'search_documentation', input: 'refund ticket owner' },
        { k: 'toolEnd', id: 'd4', label: 'no results', ms: 290 },
      ],
    },
    {
      id: 'last',
      phase: 'Call 5 of 5',
      title: '"This is your last chance to use tools"',
      active: ['agent', 'llm'],
      packet: { from: 'agent', to: 'llm', label: 'LAST_TOOL_PROMPT' },
      explain: 'Before the 5th call a system message warns the model. It still asks for a tool, and that one runs too.',
      payload: [{ title: 'Added message', body: { role: 'system', content: 'This is your last chance to use tools; answer next.' } }],
      context: { system: 395, tool_calls: 70, tool_results: 700 },
      chat: [
        { k: 'tool', id: 'd5', name: 'search_documentation', input: 'reconciliation job alerts' },
        { k: 'toolEnd', id: 'd5', label: '1 chunks from 1 documents', ms: 310 },
      ],
    },
    {
      id: 'forced',
      phase: 'Forced answer',
      title: 'Tool budget used up: call without tools',
      active: ['agent', 'llm', 'browser'],
      packet: { from: 'agent', to: 'llm', label: 'no tools' },
      explain: 'A 6th call is made with no tools bound, so the model must answer. If it still returns nothing (or only tool markup), it is retried once with a stricter note, and after that Engram answers with a list of the sources it found.',
      payload: [
        { title: 'Added message', body: { role: 'system', content: 'The tool budget is used up. Answer now from the information already gathered, and say what remains unknown.' } },
        { title: 'SSE', body: sse('answer', { delta: ANSWER }) },
      ],
      context: { system: 416, tool_definitions: 0, completion: 41 },
      chat: [{ k: 'answer', delta: ANSWER }],
    },
    {
      id: 'persist',
      phase: 'Save',
      title: 'Saved like any other turn',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'postgres', label: 'commit' },
      explain: 'Tool markup is never saved as an answer. Every tool run, including the duplicate, gets a tool_executions row. iterations is 6.',
      db: [
        { op: 'insert', table: 'messages', id: 'm1', values: { id: 'm1…', role: 'user', content: Q } },
        { op: 'insert', table: 'messages', id: 'm2', values: { id: 'm2…', role: 'assistant', content: ANSWER, meta: '{metadata: {iterations: 6}, trace, sources}' } },
        ...['refund reconciliation', 'Refund  Reconciliation', 'ledger settlement report', 'refund ticket owner', 'reconciliation job alerts'].map((query, i) => ({
          op: 'insert' as const,
          table: 'tool_executions' as const,
          id: `t${i}`,
          values: { tool_name: 'search_documentation', input: { query }, output_summary: i === 1 ? 'duplicate query' : 'chunks / no results', status: 'completed' },
        })),
      ],
      chat: [{ k: 'final', text: ANSWER }, { k: 'sources', items: [{ n: 1, location: 'payments-runbook.txt:28-58', score: 0.64 }] }, { k: 'meta', text: `${MODEL} · 6 iterations` }],
    },
  ],
};
