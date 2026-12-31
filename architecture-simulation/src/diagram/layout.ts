import { Bot, Boxes, Cpu, Database, Monitor, Plug, Server, Sparkles, Wrench, type LucideIcon } from 'lucide-react';
import type { NodeId } from '../engine/types.ts';

export const NODES: Record<NodeId, { x: number; y: number; label: string; sub: string; icon: LucideIcon }> = {
  browser: { x: 70, y: 200, label: 'Browser UI', sub: 'React, SSE', icon: Monitor },
  api: { x: 270, y: 200, label: 'FastAPI', sub: 'API', icon: Server },
  agent: { x: 490, y: 200, label: 'Agent loop', sub: 'max 5 calls', icon: Bot },
  llm: { x: 730, y: 50, label: 'LLM', sub: 'Ollama / OpenRouter', icon: Sparkles },
  embedder: { x: 730, y: 145, label: 'Embedder', sub: 'Ollama', icon: Cpu },
  qdrant: { x: 730, y: 255, label: 'Qdrant', sub: 'vectors, chunk text', icon: Boxes },
  mcp: { x: 730, y: 365, label: 'MCP server', sub: 'remote tools', icon: Plug },
  postgres: { x: 270, y: 365, label: 'Postgres', sub: 'facts, chats, jobs', icon: Database },
  worker: { x: 490, y: 365, label: 'Worker', sub: 'ingestion', icon: Wrench },
};

export const EDGES: [NodeId, NodeId][] = [
  ['browser', 'api'],
  ['api', 'agent'],
  ['api', 'llm'],
  ['api', 'postgres'],
  ['agent', 'llm'],
  ['agent', 'embedder'],
  ['agent', 'qdrant'],
  ['agent', 'mcp'],
  ['agent', 'postgres'],
  ['worker', 'postgres'],
  ['worker', 'embedder'],
  ['worker', 'qdrant'],
];

const joins = ([a, b]: [NodeId, NodeId], x: NodeId, y: NodeId) => (a === x && b === y) || (a === y && b === x);

/** The nodes a packet passes through: the direct edge, else the shortest way not using api-llm. */
export function route(from: NodeId, to: NodeId): NodeId[] {
  if (EDGES.some((e) => joins(e, from, to))) return [from, to];
  const queue: NodeId[][] = [[from]];
  const seen = new Set([from]);
  for (const path of queue) {
    const at = path[path.length - 1];
    if (at === to) return path;
    for (const [a, b] of EDGES) {
      const next = a === at ? b : b === at ? a : null;
      if (next && !seen.has(next) && !joins([a, b], 'api', 'llm')) {
        seen.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return [from, to];
}
