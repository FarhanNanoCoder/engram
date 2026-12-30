import { Activity, ChevronLeft, FileText, MessageSquare, Search, Settings, Sparkles } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { McpTrigger } from '@/features/mcp/McpTrigger';
import { cn } from '@/lib/utils';
import { HealthIndicator } from './HealthIndicator';
import { ThemeToggle } from './ThemeToggle';

const LINKS = [
  { to: '/', label: 'Chat', icon: MessageSquare },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/ingestion', label: 'Ingestion', icon: Activity },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppSidebar() {
  const { pathname } = useLocation();
  const { open, toggleSidebar, setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="flex-row items-center gap-2 border-b p-3 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-2">
        <Link
          to="/"
          className="from-primary to-info flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white"
          aria-label="Home"
        >
          <Sparkles className="size-4" aria-hidden="true" />
        </Link>
        <span className="text-gradient flex-1 truncate font-bold group-data-[collapsible=icon]:hidden">
          {import.meta.env.VITE_APP_NAME}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="hidden md:inline-flex"
          aria-label="Toggle sidebar"
          aria-expanded={open}
          onClick={toggleSidebar}
        >
          <ChevronLeft className={cn('transition-transform duration-200', !open && 'rotate-180')} />
        </Button>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Main">
            <SidebarMenu className="gap-1">
              {LINKS.map(({ to, label, icon: Icon }) => {
                const active = pathname === to || (to === '/' && pathname.startsWith('/chat/'));
                return (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={label}
                      className="text-muted-foreground data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:shadow-primary/30 data-[active=true]:hover:bg-primary/90 data-[active=true]:hover:text-primary-foreground h-10 rounded-lg data-[active=true]:shadow-md"
                    >
                      <Link to={to} aria-current={active ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                        <Icon />
                        <span>{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t">
        <McpTrigger />
        <ThemeToggle />
        <HealthIndicator />
      </SidebarFooter>
    </Sidebar>
  );
}
