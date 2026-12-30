import assert from 'node:assert/strict';
import { validateServer } from './serverValidation.ts';

assert.equal(validateServer('docs', 'https://mcp.deepwiki.com/mcp', []), null);
assert.ok(validateServer(' ', 'https://a.dev', []));
assert.ok(validateServer('x'.repeat(41), 'https://a.dev', []));
assert.ok(validateServer('a', 'ftp://a.dev', []));
assert.ok(validateServer('a', 'https://', []));
assert.ok(validateServer('a', 'https://a.dev', [{ id: '1', key: '', value: 'v' }]));
