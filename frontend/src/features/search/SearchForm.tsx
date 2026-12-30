import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { LabeledInput } from '@/components/LabeledInput';
import { OptionSelect } from '@/components/OptionSelect';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useDocuments } from '@/hooks/useDocuments';
import type { SearchRequest, SourceType } from '@/types/api';

const SOURCE_TYPES: SourceType[] = ['pdf', 'markdown', 'text', 'code', 'github'];
const ANY = { value: '', label: 'Any' };

interface Props {
  pending: boolean;
  onSearch: (request: SearchRequest) => void;
}

export function SearchForm({ pending, onSearch }: Props) {
  const [query, setQuery] = useState('');
  const [topK, setTopK] = useState('5');
  const [threshold, setThreshold] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [repositoryId, setRepositoryId] = useState('');
  const [sourceType, setSourceType] = useState('');
  const { data: documents = [] } = useDocuments();

  const toOptions = (isRepository: boolean) => [
    ANY,
    ...documents
      .filter((doc) => (doc.source_type === 'github') === isRepository)
      .map((doc) => ({ value: doc.id, label: doc.name })),
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    onSearch({
      query: query.trim(),
      top_k: topK ? Number(topK) : undefined,
      score_threshold: threshold ? Number(threshold) : undefined,
      document_id: documentId || undefined,
      repository_id: repositoryId || undefined,
      source_type: (sourceType as SourceType) || undefined,
    });
  }

  return (
    <Card>
      <CardContent>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <LabeledInput
            label="Query"
            type="search"
            required
            maxLength={2000}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="flex flex-wrap items-end gap-3">
            <LabeledInput label="Top K" type="number" min={1} max={50} className="w-24" value={topK} onChange={(e) => setTopK(e.target.value)} />
            <LabeledInput
              label="Score threshold"
              type="number"
              min={0}
              max={1}
              step="any"
              className="w-32"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
            />
            <OptionSelect label="Document" value={documentId} options={toOptions(false)} onChange={setDocumentId} />
            <OptionSelect label="Repository" value={repositoryId} options={toOptions(true)} onChange={setRepositoryId} />
            <OptionSelect
              label="Source type"
              value={sourceType}
              options={[ANY, ...SOURCE_TYPES.map((type) => ({ value: type, label: type }))]}
              onChange={setSourceType}
            />
            <Button type="submit" disabled={pending}>
              <Search />
              Search
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
