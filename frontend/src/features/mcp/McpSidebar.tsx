import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useMcpPanelOpen } from '@/hooks/useMcpPanelOpen';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { McpPanel } from './McpPanel';

const WIDTH = 340;

export function McpSidebar() {
  const { open, toggle, close } = useMcpPanelOpen();
  const narrow = useMediaQuery('(max-width: 1279px)');
  const reduced = useReducedMotion();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.code === 'KeyM') {
        event.preventDefault();
        toggle();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  if (narrow) {
    return (
      <Sheet open={open} onOpenChange={(next) => !next && close()}>
        <SheetContent id="mcp-panel" showCloseButton={false} className="w-[340px] max-w-full gap-0">
          <SheetTitle className="sr-only">MCP servers</SheetTitle>
          <SheetDescription className="sr-only">Manage remote MCP servers and their tools</SheetDescription>
          <McpPanel onClose={close} />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          id="mcp-panel"
          aria-label="MCP servers"
          className="bg-sidebar/60 h-full shrink-0 overflow-hidden border-l"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: WIDTH, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.2 }}
        >
          <div className="h-full" style={{ width: WIDTH }}>
            <McpPanel onClose={close} />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
