import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { remarkCitations } from './citations.ts';

const render = (source: string, indexes = [1, 2]) =>
  renderToStaticMarkup(
    createElement(Markdown, { remarkPlugins: [remarkGfm, remarkCitations(indexes)], children: source }),
  );
const cited = (source: string, indexes?: number[]) =>
  [...render(source, indexes).matchAll(/href="#cite-(\d+)"/g)].map((match) => Number(match[1]));

assert.deepEqual(cited('see [1].'), [1]);
assert.deepEqual(cited('[1, 2]'), [1, 2]);
assert.deepEqual(cited('facts [1][2], (see [2])'), [1, 2, 2]);
assert.deepEqual(cited('**bold**[1] and\n\n- item [2]\n\n| a |\n|---|\n| [1] |'), [1, 2, 1]);
assert.deepEqual(cited('[9][1]', [1]), [1]);
assert.deepEqual(cited('[3] [1, 9]', [1]), []);
assert.deepEqual(cited('see [1].', []), []);
assert.deepEqual(cited('a[1] arr[1][2] f()[1] x_[2]'), []);
assert.deepEqual(cited('`a [1]` ``b ` [1]`` ```c [2]```'), []);
assert.deepEqual(cited('```js\nx [1]\n```\n\n~~~\ny [2]\n~~~\n\n    z [1]\n\n```\nunclosed [2]'), []);
assert.deepEqual(cited('[1](http://x) [see [2]](http://y)'), []);
