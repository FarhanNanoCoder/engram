import assert from 'node:assert/strict';
import { formatBytes, listQuery, readFilters, writeFilters } from './filters.ts';

const read = (query: string) => readFilters(new URLSearchParams(query));

const filters = read('q=flow+chart&type=mermaid&chat=c1&sort=title');
assert.deepEqual(filters, { q: 'flow chart', type: 'mermaid', chat: 'c1', sort: 'title' });
assert.deepEqual(readFilters(writeFilters(filters)), filters);
assert.equal(writeFilters(read('')).toString(), '');
assert.deepEqual(read('type=exe&sort=size'), { q: '', type: '', chat: '', sort: 'updated' });
assert.equal(listQuery(filters, 50), 'sort=title&limit=50&offset=50&q=flow+chart&type=mermaid&conversation_id=c1');
assert.equal(listQuery(read('q=+'), 0), 'sort=updated&limit=50&offset=0');

assert.equal(formatBytes(900), '900 B');
assert.equal(formatBytes(2048), '2.0 KB');
assert.equal(formatBytes(3 * 1024 * 1024), '3.0 MB');
