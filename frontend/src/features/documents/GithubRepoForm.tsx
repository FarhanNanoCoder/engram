import { GitBranch } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { LabeledInput } from '@/components/LabeledInput';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useRegisterRepo } from '@/hooks/useRegisterRepo';

export function GithubRepoForm() {
  const [url, setUrl] = useState('');
  const [branch, setBranch] = useState('');
  const register = useRegisterRepo();

  function submit(event: FormEvent) {
    event.preventDefault();
    register.mutate(
      { url: url.trim(), branch: branch.trim() || null },
      {
        onSuccess: ({ duplicate }) => {
          setUrl('');
          setBranch('');
          toast.success(duplicate ? 'Already indexed.' : 'Queued for ingestion.');
        },
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Index a GitHub repository</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <LabeledInput
            label="Public repository URL"
            type="url"
            required
            placeholder="https://github.com/owner/repo"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <LabeledInput label="Branch (optional)" value={branch} onChange={(event) => setBranch(event.target.value)} />
          <Button type="submit" className="self-start" disabled={register.isPending}>
            <GitBranch />
            {register.isPending ? 'Registering' : 'Index repository'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
