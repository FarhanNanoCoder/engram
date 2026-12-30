import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { Input } from '../../components/ui/Field/Input';
import { Select } from '../../components/ui/Field/Select';
import { useDocuments } from '../../hooks/useDocuments';
import type { SearchRequest, SourceType } from '../../types/api';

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
      <form className="stack" onSubmit={submit}>
        <Input
          label="Query"
          type="search"
          required
          maxLength={2000}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="row">
          <Input label="Top K" type="number" min={1} max={50} value={topK} onChange={(e) => setTopK(e.target.value)} />
          <Input
            label="Score threshold"
            type="number"
            min={0}
            max={1}
            step="any"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
          <Select label="Document" value={documentId} options={toOptions(false)} onChange={(e) => setDocumentId(e.target.value)} />
          <Select label="Repository" value={repositoryId} options={toOptions(true)} onChange={(e) => setRepositoryId(e.target.value)} />
          <Select
            label="Source type"
            value={sourceType}
            options={[ANY, ...SOURCE_TYPES.map((type) => ({ value: type, label: type }))]}
            onChange={(e) => setSourceType(e.target.value)}
          />
          <Button type="submit" variant="primary" disabled={pending}>
            Search
          </Button>
        </div>
      </form>
    </Card>
  );
}
