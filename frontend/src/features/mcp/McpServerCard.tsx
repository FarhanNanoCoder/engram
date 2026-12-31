import { KeyRound, LogIn } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useDeleteMcpServer } from '@/hooks/useDeleteMcpServer';
import { useDisconnectMcpServer } from '@/hooks/useDisconnectMcpServer';
import { useMcpSignIn } from '@/hooks/useMcpSignIn';
import { useRefreshMcpServer } from '@/hooks/useRefreshMcpServer';
import { useUpdateMcpServer } from '@/hooks/useUpdateMcpServer';
import { formatDate, formatRelative } from '@/lib/format';
import type { McpServerOut } from '@/types/api';
import { McpServerDialog } from './McpServerDialog';
import { McpServerMenu } from './McpServerMenu';
import { McpStatusBadge } from './McpStatusBadge';
import { McpToolList } from './McpToolList';

export function McpServerCard({ server }: { server: McpServerOut }) {
  const { id, name, url, transport, enabled, status, last_error, last_checked_at, header_names } = server;
  const update = useUpdateMcpServer();
  const refresh = useRefreshMcpServer();
  const remove = useDeleteMcpServer();
  const disconnect = useDisconnectMcpServer();
  const signIn = useMcpSignIn(server);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const pending = update.isPending || refresh.isPending || remove.isPending || disconnect.isPending;

  return (
    <Card className="gap-2 p-3 text-sm">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold">{name}</h3>
        <Switch
          aria-label={`Enable ${name}`}
          checked={update.isPending ? (update.variables.enabled ?? enabled) : enabled}
          disabled={pending}
          onCheckedChange={(next) => update.mutate({ id, enabled: next })}
        />
        <McpServerMenu
          name={name}
          disabled={pending}
          onRefresh={() => refresh.mutate(id)}
          onEdit={() => setEditing(true)}
          onDelete={() => setConfirming(true)}
          onDisconnect={
            server.auth_type === 'oauth' && status !== 'needs_auth' ? () => disconnect.mutate(id) : undefined
          }
        />
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="text-muted-foreground truncate font-mono text-xs">
            {url}
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs break-all">{url}</TooltipContent>
      </Tooltip>
      <div className="flex flex-wrap items-center gap-1.5">
        <McpStatusBadge status={refresh.isPending ? 'connecting' : status} />
        <Badge variant="outline" className="font-mono">
          {transport}
        </Badge>
        {header_names.map((header) => (
          <Badge key={header} variant="secondary">
            <KeyRound aria-hidden="true" />
            {header}
          </Badge>
        ))}
      </div>
      {(status === 'error' || status === 'needs_auth') && !signIn.url && last_error && (
        <p className="bg-destructive/10 text-destructive max-h-24 overflow-y-auto rounded-md p-2 text-xs wrap-anywhere">
          {last_error}
        </p>
      )}
      {status === 'needs_auth' && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={pending || signIn.starting} onClick={signIn.connect}>
            <LogIn />
            {signIn.starting ? 'Connecting…' : 'Connect'}
          </Button>
          {signIn.url && (
            <span className="text-muted-foreground text-xs" role="status">
              Waiting for sign-in.{' '}
              <a href={signIn.url} target="_blank" rel="noreferrer" className="text-link underline underline-offset-4">
                Open the page
              </a>
            </span>
          )}
        </div>
      )}
      {last_checked_at && (
        <time
          dateTime={last_checked_at}
          title={formatDate(last_checked_at)}
          className="text-muted-foreground text-xs"
        >
          Checked {formatRelative(last_checked_at)}
        </time>
      )}
      <McpToolList server={server} />
      <McpServerDialog open={editing} onOpenChange={setEditing} server={server} />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${name}?`}
        description="Its tools will no longer be available in chat."
        confirmLabel="Delete"
        onConfirm={() => remove.mutate(id)}
      />
    </Card>
  );
}
