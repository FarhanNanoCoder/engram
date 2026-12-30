import { LoaderCircle } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { LabeledInput } from '@/components/LabeledInput';
import { OptionSelect } from '@/components/OptionSelect';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useCreateMcpServer } from '@/hooks/useCreateMcpServer';
import { useUpdateMcpServer } from '@/hooks/useUpdateMcpServer';
import type { McpServerOut, McpTransport } from '@/types/api';
import { McpHeadersEditor } from './McpHeadersEditor';
import { newHeaderRow, originChanged, validateServer, type HeaderRow } from './serverValidation';

const TRANSPORTS = [
  { value: 'streamable_http', label: 'Streamable HTTP' },
  { value: 'sse', label: 'SSE (legacy)' },
];

export function McpServerForm({ server, onDone }: { server?: McpServerOut; onDone: () => void }) {
  const create = useCreateMcpServer();
  const update = useUpdateMcpServer();
  const enabledId = useId();
  const [name, setName] = useState(server?.name ?? '');
  const [url, setUrl] = useState(server?.url ?? '');
  const [transport, setTransport] = useState<McpTransport>(server?.transport ?? 'streamable_http');
  const [enabled, setEnabled] = useState(server?.enabled ?? true);
  const [rows, setRows] = useState<HeaderRow[]>([]);
  const [clearHeaders, setClearHeaders] = useState(false);
  const [invalid, setInvalid] = useState<Error | null>(null);
  const pending = create.isPending || update.isPending;

  const droppingHeaders = !!server?.header_names.length && originChanged(server.url, url);

  function changeUrl(next: string) {
    setUrl(next);
    if (server && !rows.length && originChanged(server.url, next)) setRows(server.header_names.map((header) => newHeaderRow(header)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    const problem = validateServer(name, url, rows);
    setInvalid(problem ? new Error(problem) : null);
    if (problem) return;

    const filled = rows.filter((row) => row.key.trim() && row.value.trim());
    const headers = filled.length
      ? Object.fromEntries(filled.map((row) => [row.key.trim(), row.value.trim()]))
      : clearHeaders
        ? {}
        : undefined;
    const body = { name: name.trim(), url: url.trim(), transport, enabled, headers };
    if (server) update.mutate({ id: server.id, ...body }, { onSuccess: onDone });
    else create.mutate(body, { onSuccess: onDone });
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <fieldset className="flex min-w-0 flex-col gap-4" disabled={pending}>
        <LabeledInput label="Name" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} />
        <LabeledInput
          label="URL"
          type="url"
          placeholder="https://example.com/mcp"
          spellCheck={false}
          className="font-mono"
          value={url}
          onChange={(event) => changeUrl(event.target.value)}
        />
        {droppingHeaders && (
          <p className="bg-destructive/10 text-destructive rounded-md p-2 text-xs" role="alert">
            Stored headers will be removed because the URL host changed — enter them again if needed
          </p>
        )}
        <OptionSelect
          label="Transport"
          value={transport}
          options={TRANSPORTS}
          onChange={(value) => setTransport(value as McpTransport)}
        />
        {!!server?.header_names.length && (
          <div className="text-muted-foreground flex flex-col items-start gap-1 text-xs">
            <p>
              Current headers: <span className="font-mono">{server.header_names.join(', ')}</span>. Values are hidden;
              enter new headers to replace all.
            </p>
            <Button
              type="button"
              variant={clearHeaders ? 'secondary' : 'outline'}
              size="xs"
              aria-pressed={clearHeaders}
              onClick={() => setClearHeaders(!clearHeaders)}
            >
              Remove all headers
            </Button>
          </div>
        )}
        <McpHeadersEditor rows={rows} onChange={setRows} />
        <div className="flex items-center gap-2">
          <Switch id={enabledId} checked={enabled} onCheckedChange={setEnabled} />
          <Label htmlFor={enabledId}>Enabled</Label>
        </div>
      </fieldset>
      <ErrorBanner error={invalid ?? create.error ?? update.error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          {pending ? 'Connecting…' : server ? 'Save' : 'Add server'}
        </Button>
      </div>
    </form>
  );
}
