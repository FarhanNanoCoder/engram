import { BrainCircuit } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useThreadMemory } from '@/hooks/useThreadMemory';
import type { ContextUsage } from '@/types/api';
import { MemorySheet } from '../memory/MemorySheet';

export function MemoryStatus({ conversationId, usage }: { conversationId?: string; usage?: ContextUsage | null }) {
  const [viewing, setViewing] = useState(false);
  const memory = useThreadMemory(conversationId);
  // The stored memory can be newer than the one the latest turn was sent with.
  const version = memory.data?.version ?? usage?.memory_version ?? null;
  const recalled = usage?.recalled_messages ?? 0;

  return (
    <>
      <p>Thread memory: {version === null ? 'none yet' : `v${version}`}</p>
      <p>
        Recalled: {recalled} older {recalled === 1 ? 'message' : 'messages'}
      </p>
      {conversationId && (
        <>
          <Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => setViewing(true)}>
            <BrainCircuit aria-hidden="true" />
            View memory
          </Button>
          <MemorySheet conversationId={conversationId} open={viewing} onOpenChange={setViewing} />
        </>
      )}
    </>
  );
}
