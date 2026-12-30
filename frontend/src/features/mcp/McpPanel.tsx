import { Plug, Plus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { useMcpServers } from '@/hooks/useMcpServers';
import { McpServerCard } from './McpServerCard';
import { McpServerDialog } from './McpServerDialog';

export function McpPanel({ onClose }: { onClose: () => void }) {
  const servers = useMcpServers();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-1 border-b px-3 py-2">
        <h2 className="flex-1 text-sm font-semibold">MCP servers</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Add MCP server" onClick={() => setAdding(true)}>
          <Plus />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close MCP servers" onClick={onClose}>
          <X />
        </Button>
      </header>
      {/* Radix wraps the viewport content in a table, which defeats truncation. */}
      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
        <div className="flex flex-col gap-3 p-3">
          {servers.isLoading && (
            <div className="flex flex-col gap-3" role="status" aria-label="Loading MCP servers">
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
            </div>
          )}
          <ErrorBanner error={servers.error} />
          {servers.data?.length === 0 && (
            <>
              <EmptyState title="No MCP servers yet" icon={Plug}>
                The Model Context Protocol lets the chat agent use tools from remote servers.{' '}
                <a
                  href="https://modelcontextprotocol.io"
                  target="_blank"
                  rel="noreferrer"
                  className="text-link underline underline-offset-4"
                >
                  Learn about MCP
                </a>
              </EmptyState>
              <Button className="self-center" onClick={() => setAdding(true)}>
                <Plus />
                Add server
              </Button>
            </>
          )}
          <ul className="flex flex-col gap-3">
            <AnimatePresence initial={false}>
              {servers.data?.map((server) => (
                <motion.li
                  key={server.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 40 }}
                >
                  <McpServerCard server={server} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>
      </ScrollArea>
      <McpServerDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}
