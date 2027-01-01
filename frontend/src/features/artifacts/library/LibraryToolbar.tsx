import { LayoutGrid, List, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { OptionSelect } from '@/components/OptionSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useConversations } from '@/hooks/useConversations';
import { useDebounced } from '@/hooks/useDebounced';
import { artifactLabel } from '../meta';
import { ARTIFACT_TYPES, type ArtifactFilters } from './filters';

const SORT_OPTIONS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'created', label: 'Recently created' },
  { value: 'title', label: 'Title' },
];

interface Props {
  filters: ArtifactFilters;
  onChange: (patch: Partial<ArtifactFilters>) => void;
  grid: boolean;
  onGridChange: (grid: boolean) => void;
}

export function LibraryToolbar({ filters, onChange, grid, onGridChange }: Props) {
  const conversations = useConversations();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox query={filters.q} onSearch={(q) => onChange({ q })} />
        <OptionSelect
          label="Chat"
          value={filters.chat}
          options={[
            { value: '', label: 'All chats' },
            ...(conversations.data ?? []).map((chat) => ({ value: chat.id, label: chat.title ?? 'Untitled chat' })),
          ]}
          onChange={(chat) => onChange({ chat })}
        />
        <OptionSelect
          label="Sort"
          value={filters.sort}
          options={SORT_OPTIONS}
          onChange={(sort) => onChange({ sort: sort as ArtifactFilters['sort'] })}
        />
        <div className="flex gap-1" role="group" aria-label="View">
          {[
            [true, 'Grid view', LayoutGrid] as const,
            [false, 'List view', List] as const,
          ].map(([value, label, Icon]) => (
            <Button
              key={label}
              variant={grid === value ? 'secondary' : 'ghost'}
              size="icon"
              aria-label={label}
              aria-pressed={grid === value}
              onClick={() => onGridChange(value)}
            >
              <Icon />
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Type">
        {(['', ...ARTIFACT_TYPES] as const).map((type) => (
          <Button
            key={type}
            variant={filters.type === type ? 'default' : 'outline'}
            size="sm"
            className="rounded-full"
            aria-pressed={filters.type === type}
            onClick={() => onChange({ type })}
          >
            {type ? artifactLabel(type, null) : 'All'}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Typing stays local; the URL, and so the request, follows after a pause. */
function SearchBox({ query, onSearch }: { query: string; onSearch: (query: string) => void }) {
  const [text, setText] = useState(query);
  const [seen, setSeen] = useState(query);
  const debounced = useDebounced(text, 250);

  // The URL changed from outside (back button, sidebar link, clear filters).
  if (query !== seen) {
    setSeen(query);
    if (query !== debounced) setText(query);
  }

  useEffect(() => {
    if (debounced !== query) onSearch(debounced);
    // Only typing writes the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div className="relative min-w-52 flex-1">
      <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden="true" />
      <Input
        type="search"
        className="bg-card pl-9"
        placeholder="Search titles and content"
        aria-label="Search artifacts"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </div>
  );
}
