import { Plug } from 'lucide-react';
import { SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { useMcpPanelOpen } from '@/hooks/useMcpPanelOpen';
import { useMcpServers } from '@/hooks/useMcpServers';

export function McpTrigger() {
  const { open, toggle } = useMcpPanelOpen();
  const { setOpenMobile } = useSidebar();
  const connected = useMcpServers().data?.filter((server) => server.enabled && server.status === 'connected').length;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip="MCP servers (Ctrl/⌘+Shift+M)"
          isActive={open}
          aria-expanded={open}
          aria-controls={open ? 'mcp-panel' : undefined}
          aria-keyshortcuts="Control+Shift+M Meta+Shift+M"
          onClick={() => {
            setOpenMobile(false);
            toggle();
          }}
        >
          <Plug />
          <span>MCP</span>
        </SidebarMenuButton>
        {!!connected && (
          <SidebarMenuBadge className="bg-primary/20 text-link">
            {connected}
            <span className="sr-only"> connected servers</span>
          </SidebarMenuBadge>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
