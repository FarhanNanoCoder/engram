import { motion } from 'motion/react';
import { Suspense, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PageSkeleton } from '@/components/PageSkeleton';
import { AppSidebar } from './AppSidebar';

export function AppShell({ rightSlot }: { rightSlot?: ReactNode }) {
  const { pathname } = useLocation();
  const section = pathname.split('/')[1] || 'chat';

  return (
    <SidebarProvider
      className="h-dvh min-h-0"
      defaultOpen={!document.cookie.includes('sidebar_state=false')}
    >
      <AppSidebar />
      <SidebarInset className="min-h-0 min-w-0 overflow-hidden bg-transparent">
        <header className="flex items-center gap-2 border-b px-3 py-2 md:hidden">
          <SidebarTrigger />
          <span className="text-gradient font-semibold">{import.meta.env.VITE_APP_NAME}</span>
        </header>
        <motion.div
          key={section}
          className="min-h-0 flex-1"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </motion.div>
      </SidebarInset>
      {rightSlot}
    </SidebarProvider>
  );
}
