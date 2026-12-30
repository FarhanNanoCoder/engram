import { TriangleAlert } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const RELOADED_AT = 'engram.chunk-reload-at';
const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|ChunkLoadError/i;

interface Props {
  resetKey: string;
  children: ReactNode;
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    // A new deploy removes old chunks; reload once, and not again within a minute.
    if (!CHUNK_ERROR.test(`${error.name} ${error.message}`)) return;
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 60_000) return;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    window.location.reload();
  }

  componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center p-4">
        <Card className="max-w-sm items-center gap-3 p-6 text-center text-sm" role="alert">
          <TriangleAlert className="text-destructive size-6" aria-hidden="true" />
          <h2 className="font-semibold">Something went wrong</h2>
          <p className="text-muted-foreground">This page failed to load. Reloading usually fixes it.</p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </Card>
      </div>
    );
  }
}
