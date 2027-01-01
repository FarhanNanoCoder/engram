import type { Scenario, Step } from '../engine/types.ts';
import { AUTH_HITS, CONVERSATION_ID as C, MODEL, SYSTEM_PROMPT, embedRequest, hitTable, metadata, qdrantQuery, sse } from './common.ts';

const Q = 'Why do services verify tokens themselves?';
const ANSWER = 'Because RS256 lets every service verify a token with the public key, so none of them holds a signing secret [1].';
const T1a = 'The user asks about design reasons. ';
const T1b = 'I should search the docs before answering.';
const T2 = 'Source 1 says RS256 was chosen so downstream services need no signing secret. I can cite it.';
const input = { query: 'why services verify tokens themselves' };
const HITS = [{ n: 1, location: 'auth-service.md:25-28', score: 0.69 }, ...AUTH_HITS.slice(0, 2).map((h, i) => ({ ...h, n: i + 2, score: h.score - 0.14 }))];

const conversation = { op: 'insert' as const, table: 'conversations' as const, id: C, values: { id: C, title: Q, user_id: null } };

function build(thinking: boolean): Step[] {
  const system = thinking ? SYSTEM_PROMPT : `${SYSTEM_PROMPT}\n/no_think`;
  const trace = [
    ...(thinking ? [{ type: 'thinking', step: 1, text: T1a + T1b, duration_ms: 2100 }] : []),
    { type: 'tool', id: 'call_b21', tool: 'search_documentation', status: 'completed', duration_ms: 397, input, summary: '3 chunks from 2 documents' },
    ...(thinking ? [{ type: 'thinking', step: 2, text: T2, duration_ms: 1600 }] : []),
  ];
  const steps: (Step | false)[] = [
    {
      id: 'send',
      phase: 'Prepare',
      title: thinking ? 'Ask, with a thinking model (OLLAMA_THINK=true)' : 'Ask, with thinking switched off',
      active: ['browser', 'api'],
      packet: { from: 'browser', to: 'api', label: 'POST /chat/stream' },
      explain: thinking
        ? 'Provider and model are chosen exactly as usual. With OLLAMA_THINK=true the /no_think switch is not added, so a thinking model such as Qwen3 reasons before it acts.'
        : 'Same question, same model. OLLAMA_THINK is false (the default), so the system prompt ends with /no_think. Thinking-only builds ignore the switch, and a model that cannot reason behaves like this anyway.',
      payload: [{ title: 'messages', body: [{ role: 'system', content: system }, { role: 'user', content: Q }] }],
      context: { system: thinking ? 380 : 383, tool_definitions: 1341, user_message: 8 },
      db: [conversation],
      chat: [{ k: 'user', text: Q }],
    },
    thinking && {
      id: 'think1',
      phase: 'Agent loop',
      title: 'Reasoning streams first',
      active: ['llm', 'agent', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'event: thinking' },
      explain: 'Reasoning comes in a separate "reasoning" field (or "reasoning_content"), and Engram forwards it as thinking events into a collapsible block. On OpenRouter, models that stay silent by default are sent reasoning: {enabled: true}.',
      payload: [
        { title: 'Stream chunk from the model', body: { choices: [{ delta: { reasoning: T1a } }] } },
        { title: 'SSE', body: sse('thinking', { step: 1, delta: T1a }) },
      ],
      chat: [{ k: 'think', step: 1, delta: T1a }],
    },
    thinking && {
      id: 'think-tags',
      phase: 'Agent loop',
      title: 'Or inline <think> tags: ThinkSplitter',
      active: ['llm', 'agent', 'browser'],
      packet: { from: 'agent', to: 'browser', label: 'event: thinking' },
      explain: 'Some chat templates put the reasoning inline between <think> tags. A tag can be cut in half across chunks, so ThinkSplitter holds back anything that could be the start of a tag. If a </think> appears with no opening tag, the text so far was thinking after all, and answer_reset is sent.',
      payload: [
        { title: 'Chunks in, parts out', body: `feed("I should search the docs before answering.</th")  -> ("thinking", "I should search the docs before answering.")   "</th" held back\nfeed("ink>")                                          -> block closed` },
        { title: 'SSE', body: sse('thinking', { step: 1, delta: T1b }) },
      ],
      chat: [{ k: 'think', step: 1, delta: T1b }],
    },
    {
      id: 'tool-start',
      phase: 'Agent loop',
      title: thinking ? 'Then the tool call' : 'Straight to the tool call',
      active: ['agent', 'llm', 'browser'],
      packet: { from: 'agent', to: 'browser', label: 'event: tool_start' },
      explain: thinking
        ? 'After thinking, the model asks for the search. Thinking is never sent back to the model on the next call.'
        : 'No thinking events at all: the first thing you see is the search step.',
      payload: [{ title: 'SSE', body: sse('tool_start', { id: 'call_b21', tool: 'search_documentation', input, step: thinking ? 1 : 0 }) }],
      context: { tool_calls: 13 },
      chat: [{ k: 'tool', id: 'call_b21', name: 'search_documentation', input: input.query }],
    },
    {
      id: 'retrieve',
      phase: 'Retrieval',
      title: 'Embed and search',
      active: ['agent', 'embedder', 'qdrant'],
      packet: { from: 'agent', to: 'qdrant', label: 'embed, then search' },
      explain: 'Identical for both kinds of model: thinking changes what you see, not how retrieval works.',
      payload: [{ title: 'Ollama', body: embedRequest(input.query) }, { title: 'Qdrant', body: qdrantQuery }, { title: 'Results', body: hitTable(HITS) }],
    },
    {
      id: 'tool-end',
      phase: 'Retrieval',
      title: 'tool_end: chunks come back',
      active: ['qdrant', 'agent', 'browser'],
      packet: { from: 'agent', to: 'browser', label: 'event: tool_end' },
      explain: 'The step gets its duration and a short label.',
      payload: [{ title: 'SSE', body: sse('tool_end', { id: 'call_b21', tool: 'search_documentation', status: 'completed', duration_ms: 397, error: null, summary: '3 chunks from 2 documents', retrieved_chunks: 3 }) }],
      context: { tool_results: 330 },
      chat: [{ k: 'toolEnd', id: 'call_b21', label: '3 chunks from 2 documents', ms: 397 }],
    },
    thinking && {
      id: 'think2',
      phase: 'Agent loop',
      title: 'A second thinking block',
      active: ['llm', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'event: thinking' },
      explain: 'Each LLM call that reasons opens a new block, so step goes up to 2.',
      payload: [{ title: 'SSE', body: sse('thinking', { step: 2, delta: T2 }) }],
      chat: [{ k: 'think', step: 2, delta: T2 }],
    },
    {
      id: 'answer',
      phase: 'Agent loop',
      title: 'The answer streams',
      active: ['llm', 'agent', 'browser'],
      packet: { from: 'llm', to: 'browser', label: 'event: answer' },
      explain: 'Answer text is a separate event type from thinking, so the UI keeps the two apart.',
      payload: [{ title: 'SSE', body: sse('answer', { delta: ANSWER }) }],
      context: { completion: 27 },
      chat: [{ k: 'answer', delta: ANSWER }],
    },
    {
      id: 'persist',
      phase: 'Save',
      title: thinking ? 'Save with the thinking in meta.trace' : 'Save: the trace has only the tool step',
      active: ['api', 'postgres', 'browser'],
      packet: { from: 'api', to: 'postgres', label: 'meta.trace' },
      explain: thinking
        ? 'The ordered timeline (thinking, tool, thinking) is saved with the answer, so reopening the chat shows it again. It is for you only: history sent to the model contains just the answer text.'
        : 'Compare with the thinking variant: the same answer, a shorter trace, and fewer output tokens.',
      payload: [{ title: 'messages.meta.trace', body: trace }, { title: 'done metadata', body: metadata({ retrieval_count: 3, completion_tokens: thinking ? 214 : 61, latency_ms: thinking ? 11800 : 5900, llm_latency_ms: thinking ? 11200 : 5300, retrieval_latency_ms: 397 }) }],
      db: [
        { op: 'insert', table: 'messages', id: 'm1', values: { id: 'm1…', conversation_id: C, role: 'user', content: Q } },
        { op: 'insert', table: 'messages', id: 'm2', values: { id: 'm2…', conversation_id: C, role: 'assistant', content: ANSWER, meta: { trace, stopped: false, sources: '[3]' } } },
        { op: 'insert', table: 'tool_executions', id: 't1', values: { id: 't1…', conversation_id: C, message_id: 'm2…', tool_name: 'search_documentation', input, status: 'completed', duration_ms: 397 } },
      ],
      chat: [{ k: 'final', text: ANSWER }, { k: 'sources', items: HITS }, { k: 'meta', text: `${MODEL} · ${thinking ? '11.8' : '5.9'} s · 2 iterations` }],
    },
  ];
  return steps.filter((s): s is Step => Boolean(s));
}

const base = { group: 'Chat' as const, title: 'Thinking vs not', variantOf: 'thinking', blurb: 'Same question, with and without reasoning', contextWindow: 32768, chat: [{ k: 'title' as const, text: Q }] };

export const thinkingOn: Scenario = { ...base, id: 'thinking', variantLabel: 'Thinking', steps: build(true) };
export const thinkingOff: Scenario = { ...base, id: 'no-thinking', variantLabel: 'Non-thinking', steps: build(false) };
