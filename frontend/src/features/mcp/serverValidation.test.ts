import assert from 'node:assert/strict';
import { newHeaderRow, originChanged, validateServer } from './serverValidation.ts';

assert.equal(validateServer('docs', 'https://mcp.deepwiki.com/mcp', []), null);
assert.ok(validateServer(' ', 'https://a.dev', []));
assert.ok(validateServer('x'.repeat(41), 'https://a.dev', []));
assert.ok(validateServer('a', 'ftp://a.dev', []));
assert.ok(validateServer('a', 'https://', []));
assert.ok(validateServer('a', 'https://a.dev', [{ id: '1', key: '', value: 'v' }]));

assert.equal(originChanged('https://a.dev/mcp', ' https://a.dev/other '), false);
assert.equal(originChanged('https://a.dev/mcp', 'https://b.dev/mcp'), true);
assert.equal(originChanged('https://a.dev/mcp', 'http://a.dev/mcp'), true);
assert.equal(originChanged('https://a.dev/mcp', 'https://'), false);
assert.notEqual(newHeaderRow().id, newHeaderRow().id);
