import type { ArtifactRef, ChatRequest, ChatResponse, MessageOut, StreamEvent, TraceItem } from '../../../types/api';

export interface Turn {
  request: ChatRequest;
  status: 'streaming' | 'done' | 'stopped' | 'error';
  trace: TraceItem[];
  answer: string;
  artifacts: ArtifactRef[];
  /** Saved messages that preceded this turn; undefined while the thread was not loaded yet. */
  baseCount?: number;
  conversationId?: string;
  /** The server has accepted the turn, so it will save it. */
  started: boolean;
  created: boolean;
  response?: ChatResponse;
  error?: { detail: string; status: number };
}

export const newTurn = (request: ChatRequest, baseCount?: number): Turn => ({
  request,
  baseCount,
  status: 'streaming',
  trace: [],
  answer: '',
  artifacts: [],
  conversationId: request.conversation_id,
  started: false,
  created: false,
});

function close(trace: TraceItem[], now: number): TraceItem[] {
  return trace.map((item) =>
    item.duration_ms === null ? { ...item, duration_ms: now - (item.startedAt ?? now) } : item,
  );
}

function closeThinking(trace: TraceItem[], now: number) {
  const last = trace.at(-1);
  return last?.type === 'thinking' && last.duration_ms === null ? close(trace, now) : trace;
}

/** Ends a turn that will get no more events: nothing may keep spinning. */
export function endTurn(turn: Turn, status: 'stopped' | 'error', now: number): Turn {
  const trace = close(turn.trace, now).map((item) =>
    item.type === 'tool' && item.status === 'running' ? { ...item, status: 'failed' as const } : item,
  );
  return { ...turn, status, trace };
}

export function applyEvent(turn: Turn, event: StreamEvent, now: number): Turn {
  switch (event.type) {
    case 'start':
      return { ...turn, conversationId: event.conversation_id, started: true, created: event.created };
    case 'thinking': {
      const last = turn.trace.at(-1);
      if (last?.type === 'thinking' && last.step === event.step && last.duration_ms === null) {
        return { ...turn, trace: [...turn.trace.slice(0, -1), { ...last, text: last.text + event.delta }] };
      }
      const block: TraceItem = { type: 'thinking', step: event.step, text: event.delta, duration_ms: null, startedAt: now };
      return { ...turn, trace: [...closeThinking(turn.trace, now), block] };
    }
    case 'tool_start': {
      const { id, tool, input } = event;
      const step: TraceItem = {
        type: 'tool',
        id,
        tool,
        input,
        status: 'running',
        duration_ms: null,
        startedAt: now,
        error: null,
        summary: null,
      };
      return { ...turn, trace: [...closeThinking(turn.trace, now), step] };
    }
    case 'tool_end': {
      const { id, status, duration_ms, error, summary } = event;
      return {
        ...turn,
        trace: turn.trace.map((item) =>
          item.type === 'tool' && item.id === id ? { ...item, status, duration_ms, error, summary } : item,
        ),
      };
    }
    case 'artifact':
      return { ...turn, artifacts: [...turn.artifacts, event.artifact], trace: closeThinking(turn.trace, now) };
    case 'answer':
      return { ...turn, answer: turn.answer + event.delta, trace: closeThinking(turn.trace, now) };
    case 'answer_reset': {
      if (!turn.answer) return turn;
      const trace = [...turn.trace];
      const at = trace.map((item) => item.type).lastIndexOf('thinking');
      const block = trace[at];
      if (block?.type === 'thinking') {
        trace[at] = { ...block, text: `${block.text}\n\n${turn.answer}` };
      } else {
        trace.push({ type: 'thinking', step: 0, text: turn.answer, duration_ms: 0 });
      }
      return { ...turn, answer: '', trace };
    }
    case 'done':
      return {
        ...turn,
        status: 'done',
        response: event.response,
        answer: event.response.answer,
        trace: event.response.trace ?? close(turn.trace, now),
      };
    case 'error':
      return { ...endTurn(turn, 'error', now), error: { detail: event.detail, status: event.status } };
    default:
      return turn;
  }
}

/** The turn's answer as it will be saved; a retry keeps the id of the message it replaces. */
export function assistantMessage(turn: Turn, created_at = new Date().toISOString()): MessageOut {
  const { response, trace, artifacts } = turn;
  return {
    id: response?.message_id ?? turn.request.retry_message_id ?? 'pending-assistant',
    role: 'assistant',
    content: turn.answer,
    meta: response
      ? {
          sources: response.sources,
          tool_executions: response.tool_executions,
          metadata: response.metadata,
          trace,
          artifacts,
          stopped: response.stopped,
        }
      : { trace, artifacts, stopped: turn.status === 'stopped' },
    created_at,
  };
}

/** The turn as the two messages it will be saved as. */
export function turnMessages(turn: Turn): MessageOut[] {
  const reply = assistantMessage(turn);
  return [
    { id: 'pending-user', role: 'user', content: turn.request.message ?? '', meta: null, created_at: reply.created_at },
    reply,
  ];
}

export const replaceRetried = (messages: MessageOut[], turn: Turn) =>
  messages.map((message) =>
    message.id === turn.request.retry_message_id ? assistantMessage(turn, message.created_at) : message,
  );
