import assert from 'node:assert/strict';
import { linkCitations } from './citations.ts';

assert.equal(linkCitations('see [1].', [1]), 'see [\\[1\\]](#cite-1).');
assert.equal(linkCitations('[1, 2]', [1, 2]), '[\\[1\\]](#cite-1)[\\[2\\]](#cite-2)');
assert.equal(linkCitations('[3]', [1]), '[3]');
assert.equal(linkCitations('`a[1]` ```\nb[1]\n```', [1]), '`a[1]` ```\nb[1]\n```');
assert.equal(linkCitations('[1](http://x)', [1]), '[1](http://x)');
assert.equal(linkCitations('see [1].', []), 'see [1].');
assert.equal(linkCitations('[1, 9] [9][1]', [1]), '[1, 9] [9][\\[1\\]](#cite-1)');
