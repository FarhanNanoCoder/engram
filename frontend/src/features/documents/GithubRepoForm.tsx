import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { Input } from '../../components/ui/Field/Input';
import { useRegisterRepo } from '../../hooks/useRegisterRepo';

export function GithubRepoForm() {
  const [url, setUrl] = useState('');
  const [branch, setBranch] = useState('');
  const register = useRegisterRepo();

  function submit(event: FormEvent) {
    event.preventDefault();
    register.mutate(
      { url: url.trim(), branch: branch.trim() || null },
      {
        onSuccess: () => {
          setUrl('');
          setBranch('');
        },
      },
    );
  }

  return (
    <Card>
      <h2>Index a GitHub repository</h2>
      <form className="stack" onSubmit={submit}>
        <Input
          label="Public repository URL"
          type="url"
          required
          placeholder="https://github.com/owner/repo"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <Input label="Branch (optional)" value={branch} onChange={(event) => setBranch(event.target.value)} />
        <ErrorBanner error={register.error} />
        {register.data && (
          <span className="muted" role="status">
            {register.data.duplicate ? 'Already indexed.' : 'Queued for ingestion.'}
          </span>
        )}
        <div>
          <Button type="submit" variant="primary" disabled={register.isPending}>
            {register.isPending ? 'Registering' : 'Index repository'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
