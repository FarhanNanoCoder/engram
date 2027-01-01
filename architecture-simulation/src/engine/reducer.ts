import { SEGMENTS } from './types.ts';
import type { Breakdown, ChatOp, DocView, HistoryMessage, Mutation, Scenario, SourceChip, TableName, Values } from './types.ts';

export interface Row {
  id: string;
  values: Values;
  /** what the current step did to this row */
  change?: 'insert' | 'update' | 'delete';
  changed: string[];
}

export type TraceItem =
  | { type: 'thinking'; step: number; text: string }
  | { type: 'tool'; id: string; name: string; input: string; badge?: string; done?: { label: string; ms: number; failed?: boolean } };

export interface ChatState {
  history: HistoryMessage[];
  title?: string;
  user?: string;
  status?: string;
  trace: TraceItem[];
  answer: string;
  sources: SourceChip[];
  cards: { title: string; sub: string }[];
  panel?: { title: string; version: number; lines: string[] };
  meta?: string;
  doc?: DocView;
}

export interface SimState {
  tables: Partial<Record<TableName, Row[]>>;
  chat: ChatState;
  context: Breakdown;
}

const emptyChat = (): ChatState => ({ history: [], trace: [], answer: '', sources: [], cards: [] });

function mutate(state: SimState, m: Mutation, live: boolean) {
  const rows = (state.tables[m.table] ??= []);
  const at = rows.findIndex((r) => r.id === m.id);
  if (m.op === 'insert') {
    if (at >= 0) throw new Error(`${m.table}: ${m.id} already exists`);
    rows.push({ id: m.id, values: { ...m.values }, change: live ? 'insert' : undefined, changed: [] });
    return;
  }
  const row = rows[at];
  if (!row) throw new Error(`${m.table}: no row ${m.id}`);
  if (m.op === 'delete') {
    if (live) row.change = 'delete';
    else rows.splice(at, 1);
    return;
  }
  if (live) {
    row.change ??= 'update';
    row.changed.push(...Object.keys(m.values).filter((k) => JSON.stringify(row.values[k]) !== JSON.stringify(m.values[k])));
  }
  Object.assign(row.values, m.values);
}

function apply(chat: ChatState, op: ChatOp) {
  switch (op.k) {
    case 'user':
      chat.user = op.text;
      break;
    case 'status':
      chat.status = op.text;
      break;
    case 'think': {
      const last = chat.trace.at(-1);
      if (last?.type === 'thinking' && last.step === op.step) last.text += op.delta;
      else chat.trace.push({ type: 'thinking', step: op.step, text: op.delta });
      break;
    }
    case 'tool':
      chat.trace.push({ type: 'tool', id: op.id, name: op.name, input: op.input, badge: op.badge });
      break;
    case 'toolEnd': {
      const item = chat.trace.find((t) => t.type === 'tool' && t.id === op.id);
      if (item?.type === 'tool') item.done = { label: op.label, ms: op.ms, failed: op.failed };
      break;
    }
    case 'answer':
      chat.answer += op.delta;
      break;
    case 'reset': {
      // same rule as TurnRecorder.answer_reset: prose moves into the latest thinking block
      const text = chat.answer.replace(/<tool_call>[\s\S]*?(<\/tool_call>|$)/g, '').trim();
      if (text) {
        const block = [...chat.trace].reverse().find((t) => t.type === 'thinking');
        if (block?.type === 'thinking') block.text += `\n\n${text}`;
        else chat.trace.push({ type: 'thinking', step: 1, text });
      }
      chat.answer = '';
      break;
    }
    case 'final':
      chat.answer = op.text;
      chat.status = undefined;
      break;
    case 'sources':
      chat.sources = op.items;
      break;
    case 'meta':
      chat.meta = op.text;
      break;
    case 'title':
      chat.title = op.text;
      break;
    case 'history':
      chat.history = op.messages;
      break;
    case 'card':
      chat.cards.push({ title: op.title, sub: op.sub });
      break;
    case 'panel':
      chat.panel = { title: op.title, version: op.version, lines: op.lines };
      break;
    case 'clearReply':
      Object.assign(chat, { trace: [], answer: '', sources: [], cards: [], meta: undefined, status: undefined });
      break;
    case 'doc':
      chat.doc = { name: '', status: 'PENDING', ...chat.doc, ...op.patch };
      break;
  }
}

/** State after the first `index + 1` steps. Rows touched by step `index` are flagged. */
export function stateAt(scenario: Scenario, index: number): SimState {
  const state: SimState = {
    tables: {},
    chat: emptyChat(),
    context: Object.fromEntries(SEGMENTS.map((s) => [s, 0])) as Breakdown,
  };
  for (const m of scenario.seed ?? []) mutate(state, m, false);
  for (const op of scenario.chat ?? []) apply(state.chat, structuredClone(op));
  scenario.steps.slice(0, index + 1).forEach((step, i) => {
    for (const m of step.db ?? []) mutate(state, structuredClone(m), i === index);
    for (const op of step.chat ?? []) apply(state.chat, structuredClone(op));
    Object.assign(state.context, step.context);
  });
  return state;
}

export const usedTokens = (b: Breakdown) => SEGMENTS.reduce((sum, s) => sum + b[s], 0);
