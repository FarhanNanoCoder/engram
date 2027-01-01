import assert from 'node:assert/strict';
import { downloadName, htmlDocument, svgDocument, wrapperDocument } from './documents.ts';

assert.equal(downloadName('Sales Dashboard!', 'html', null), 'sales-dashboard.html');
assert.equal(downloadName('../..', 'mermaid', null), 'artifact.mmd');
assert.equal(downloadName('Notes', 'markdown', null), 'notes.md');
assert.equal(downloadName('Logo', 'svg', null), 'logo.svg');
assert.equal(downloadName('Parser', 'code', 'py'), 'parser.py');
assert.equal(downloadName('Parser', 'code', 'TypeScript'), 'parser.ts');
assert.equal(downloadName('Parser', 'code', null), 'parser.txt');

// The policy precedes everything the artifact brings, even a fake head in a comment.
const page = htmlDocument('<!-- <head> --><script>fetch("/x")</script>');
assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<!-- <head>'));
assert.ok(page.includes("default-src 'none'"));
assert.ok(!page.includes('connect-src') && !page.includes("'unsafe-eval'"));
assert.ok(svgDocument('<svg/>').includes('Content-Security-Policy'));

const wrapper = wrapperDocument('</title><script>', '"></iframe><script>alert(1)</script>', 'allow-scripts');
assert.equal(wrapper.match(/<script/g), null);
assert.ok(wrapper.includes('sandbox="allow-scripts"') && !wrapper.includes('allow-same-origin'));
