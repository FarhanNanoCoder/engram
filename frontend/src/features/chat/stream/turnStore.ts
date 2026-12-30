import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { streamChat } from '../../../api/chatStream';
import { ApiError } from '../../../api/client';
import { getConversation } from '../../../api/conversations';
import { queryKeys } from '../../../hooks/queryKeys';
import type { ChatRequest, ConversationDetail, StreamEvent } from '../../../types/api';
import { applyEvent, endTurn, newTurn, turnMessages, type Turn } from './turnReducer';

export const NEW_CHAT = 'new';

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

const keyOf = (entry: Entry) => [...entries].find(([, value]) => value === entry)?.[0];

function remove(entry: Entry) {
  const key = keyOf(entry);
  if (key === undefined) return;
  entries.delete(key);
  changed();
}

export function startTurn(request: ChatRequest, deps: Deps) {
  const key = request.conversation_id ?? NEW_CHAT;
  const cached = deps.client.getQueryData<ConversationDetail>(queryKeys.conversation(key));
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
      title: turn.request.message.slice(0, 60),
      created_at: now,
      updated_at: now,
      messages: [],
      tool_executions: [],
    };
    return { ...conversation, messages: [...conversation.messages.slice(0, turn.baseCount), ...turnMessages(turn)] };
  });
  // After the cache has notified its observers, so the bubble never blinks out.
  await new Promise((resolve) => setTimeout(resolve));
  remove(entry);
}

async function finish(entry: Entry) {
  await save(entry);
  const { client } = entry.deps;
  void client.invalidateQueries({ queryKey: queryKeys.conversation(entry.turn.conversationId!) });
  void client.invalidateQueries({ queryKey: queryKeys.conversations });
}

export function stopTurn(key: string) {
  const entry = entries.get(key);
  if (entry?.turn.status !== 'streaming') return;
  entry.controller.abort();
  entry.turn = endTurn(entry.turn, 'stopped', Date.now());
  changed();
  if (entry.turn.started) void syncStopped(entry);
  else refetchUnstarted(entry);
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

export function discardTurn(key: string) {
  const entry = entries.get(key);
  if (!entry) return;
  entry.controller.abort();
  remove(entry);
}
