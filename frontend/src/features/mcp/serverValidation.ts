export interface HeaderRow {
  id: string;
  key: string;
  value: string;
}

let rowCount = 0;

// crypto.randomUUID is unavailable on non-secure origins.
export const newHeaderRow = (key = ''): HeaderRow => ({ id: `header-${++rowCount}`, key, value: '' });

export function originChanged(from: string, to: string): boolean {
  return URL.canParse(from) && URL.canParse(to.trim()) && new URL(from).origin !== new URL(to.trim()).origin;
}

export function validateServer(name: string, url: string, rows: HeaderRow[]): string | null {
  const length = name.trim().length;
  if (length < 1 || length > 40) return 'Name must be 1 to 40 characters.';
  if (!/^https?:\/\/[^\s/]/i.test(url.trim()) || !URL.canParse(url.trim())) {
    return 'URL must be a valid http or https address.';
  }
  if (rows.some((row) => row.value && !row.key.trim())) return 'Every header value needs a name.';
  const keys = rows.map((row) => row.key.trim().toLowerCase()).filter(Boolean);
  if (new Set(keys).size !== keys.length) return 'Header names must be unique.';
  return null;
}
