import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { streamChat } from '../../../api/chatStream';
import { ApiError } from '../../../api/client';
import { getConversation } from '../../../api/conversations';
import { queryKeys } from '../../../hooks/queryKeys';
import type { ChatRequest, ConversationDetail, StreamEvent } from '../../../types/api';
import { applyEvent, endTurn, newTurn, replaceRetried, turnMessages, type Turn } from './turnReducer';

export const NEW_CHAT = 'new';

/** A retry runs beside its thread's turn, so it is keyed by the message it regenerates. */
export const turnKey = (conversationId: string | undefined, retryId?: string) =>
  retryId ? `${conversationId}:${retryId}` : (conversationId ?? NEW_CHAT);

interface Deps {
  client: QueryClient;
  /** Opens a path, but only if the user is still on `from`. */
  redirect: (from: string, to: string) => void;
}

interface Entry {
  turn: Turn;
  controller: AbortController;
  deps: Deps;
}

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let frame = 0;

function flush() {
  cancelAnimationFrame(frame);
  frame = 0;
  listeners.forEach((listener) => listener());
}

// Token deltas are painted at most once per frame; everything else right away.
function changed(delta = false) {
  if (!delta) flush();
  else frame ||= requestAnimationFrame(flush);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useTurn(key: string) {
  return useSyncExternalStore(subscribe, () => entries.get(key)?.turn);
}

/** The message being regenerated in this thread right now, if any. */
export function useRetryingId(conversationId: string | undefined) {
  return useSyncExternalStore(subscribe, () => {
    for (const { turn } of entries.values()) {
      if (turn.status === 'streaming' && turn.conversationId === conversationId && turn.request.retry_message_id) {
        return turn.request.retry_message_id;
      }
    }
  });
}

const keyOf = (entry: Entry) => [...entries].find(([, value]) => value === entry)?.[0];

function remove(entry: Entry) {
  const key = keyOf(entry);
  if (key === undefined) return;
  entries.delete(key);
  changed();
}

export function startTurn(request: ChatRequest, deps: Deps) {
  const thread = request.conversation_id ?? NEW_CHAT;
  const key = turnKey(request.conversation_id, request.retry_message_id);
  const cached = deps.client.getQueryData<ConversationDetail>(queryKeys.conversation(thread));
  const entry: Entry = {
    turn: newTurn(request, key === NEW_CHAT ? 0 : cached?.messages.length),
    controller: new AbortController(),
    deps,
  };
  entries.get(key)?.controller.abort();
  entries.set(key, entry);
  changed();
  void run(entry);
}

async function run(entry: Entry) {
  const { signal } = entry.controller;
  try {
    await streamChat(entry.turn.request, signal, (event) => !signal.aborted && receive(entry, event));
    if (!signal.aborted && entry.turn.status === 'streaming') {
      receive(entry, { type: 'error', detail: 'Connection lost before the answer finished.', status: 0 });
    }
  } catch (error) {
    if (signal.aborted || entry.turn.status !== 'streaming') return;
    const status = error instanceof ApiError ? error.status : 0;
    const detail = error instanceof Error ? error.message : 'The stream failed.';
    receive(entry, { type: 'error', detail, status });
  }
}

function receive(entry: Entry, event: StreamEvent) {
  entry.turn = applyEvent(entry.turn, event, Date.now());
  const { client, redirect } = entry.deps;
  if (event.type === 'start') {
    const key = keyOf(entry);
    if (key === NEW_CHAT) {
      entries.delete(key);
      entries.set(event.conversation_id, entry);
    }
    changed();
    void client.invalidateQueries({ queryKey: queryKeys.conversations });
    if (key === NEW_CHAT) redirect('/', `/chat/${event.conversation_id}`);
    return;
  }
  changed(event.type === 'thinking' || event.type === 'answer');
  if (event.type === 'artifact') void client.invalidateQueries({ queryKey: queryKeys.artifacts });
  if (event.type === 'done') void finish(entry);
  if (event.type === 'error' && entry.turn.created) setTimeout(() => void forgetIfDeleted(entry), 500);
}

/** Writes the finished turn into the query cache and drops the live entry. */
async function save(entry: Entry) {
  const { turn, deps } = entry;
  const id = turn.conversationId!;
  const queryKey = queryKeys.conversation(id);
  await deps.client.cancelQueries({ queryKey });
  deps.client.setQueryData<ConversationDetail>(queryKey, (old) => {
    const now = new Date().toISOString();
    const conversation = old ?? {
      id,
      title: turn.request.message?.slice(0, 60) ?? null,
      created_at: now,
      updated_at: now,
      messages: [],
      tool_executions: [],
    };
    const messages = turn.request.retry_message_id
      ? replaceRetried(conversation.messages, turn)
      : [...conversation.messages.slice(0, turn.baseCount), ...turnMessages(turn)];
    return { ...conversation, messages };
  });
  // After the cache has notified its observers, so the bubble never blinks out.
  await new Promise((resolve) => setTimeout(resolve));
  remove(entry);
}

async function finish(entry: Entry) {
  await save(entry);
  const { client } = entry.deps;
  const refresh = () => {
    void client.invalidateQueries({ queryKey: queryKeys.conversation(entry.turn.conversationId!) });
    void client.invalidateQueries({ queryKey: queryKeys.conversations });
  };
  refresh();
  // A first answer gets its title from a small model a moment later, and thread memory is updated after any turn.
  const first = !entry.turn.baseCount && !entry.turn.request.retry_message_id;
  for (const delay of [3000, 10000]) {
    setTimeout(() => {
      if (first) refresh();
      void client.invalidateQueries({ queryKey: queryKeys.memory(entry.turn.conversationId!) });
    }, delay);
  }
}

export function stopTurn(key: string) {
  const entry = entries.get(key);
  if (entry?.turn.status !== 'streaming') return;
  entry.controller.abort();
  entry.turn = endTurn(entry.turn, 'stopped', Date.now());
  if (entry.turn.request.retry_message_id) return void stopRetry(entry);
  changed();
  if (entry.turn.started) void syncStopped(entry);
  else refetchUnstarted(entry);
}

// The server replaces the original only if the stopped retry had answer text.
async function stopRetry(entry: Entry) {
  const { turn, deps } = entry;
  if (turn.answer) await save(entry);
  else remove(entry);
  const queryKey = queryKeys.conversation(turn.conversationId!);
  // Twice: the server saves only once it notices the disconnect.
  for (const delay of [1500, 5000]) setTimeout(() => void deps.client.invalidateQueries({ queryKey }), delay);
}

// `start` may have been sent and the turn saved without it reaching us. The delay lets the server notice the disconnect.
function refetchUnstarted({ turn, deps }: Entry) {
  setTimeout(() => {
    void deps.client.invalidateQueries({ queryKey: queryKeys.conversations });
    if (turn.conversationId) void deps.client.invalidateQueries({ queryKey: queryKeys.conversation(turn.conversationId) });
  }, 1500);
}

// The server saves the partial turn only once it notices the disconnect.
async function syncStopped(entry: Entry) {
  const { turn, deps } = entry;
  const id = turn.conversationId!;
  await save(entry);
  const expected = (turn.baseCount ?? 0) + 2;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    const saved = await getConversation(id).catch(() => null);
    if (saved && saved.messages.length >= expected) {
      deps.client.setQueryData(queryKeys.conversation(id), saved);
      break;
    }
  }
  void deps.client.invalidateQueries({ queryKey: queryKeys.conversations });
}

// A failed first turn may take its empty conversation with it; fall back to the new-chat screen.
async function forgetIfDeleted(entry: Entry) {
  const id = entry.turn.conversationId!;
  const gone = await getConversation(id).then(
    () => false,
    (error) => error instanceof ApiError && error.status === 404,
  );
  if (!gone || entries.get(id) !== entry) return;
  entries.delete(id);
  entry.turn = { ...entry.turn, conversationId: undefined, baseCount: 0 };
  entries.set(NEW_CHAT, entry);
  changed();
  entry.deps.redirect(`/chat/${id}`, '/');
  entry.deps.client.removeQueries({ queryKey: queryKeys.conversation(id) });
  void entry.deps.client.invalidateQueries({ queryKey: queryKeys.conversations });
}

/** Drops a thread's live turn and any retries in it. */
export function discardTurn(conversationId: string) {
  for (const [key, entry] of entries) {
    if (key !== conversationId && !key.startsWith(`${conversationId}:`)) continue;
    entry.controller.abort();
    remove(entry);
  }
}
