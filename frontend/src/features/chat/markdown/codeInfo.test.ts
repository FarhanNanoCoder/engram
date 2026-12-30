import assert from 'node:assert/strict';
import { blockTitle, fileName, isBigBlock, toSnippet } from './codeInfo.ts';
import { clampPanelWidth } from './panelWidth.ts';

const lines = (count: number) => Array(count).fill('x').join('\n');
assert.equal(isBigBlock(lines(20)), false);
assert.equal(isBigBlock(lines(21)), true);
assert.equal(isBigBlock('x'.repeat(1201)), true);

assert.deepEqual(toSnippet('a\n', 'TSX'), { code: 'a', language: 'typescript' });
assert.equal(toSnippet('a').language, 'text');
assert.equal(fileName('python'), 'snippet.py');
assert.equal(fileName('elixir'), 'snippet.txt');

const title = (code: string, fence?: string) => blockTitle(toSnippet(code, fence));
assert.equal(title('\n// Retry helper\nrun()', 'ts'), 'Retry helper');
assert.equal(title('/* Theme */', 'css'), 'Theme');
assert.equal(title('# Load config\nimport os', 'py'), 'Load config');
assert.equal(title('#!/bin/sh\nls', 'sh'), 'Bash · 2 lines');
assert.equal(title('#[derive(Debug)]', 'rust'), 'Rust · 1 lines');
assert.equal(title('# Heading\n+--+'), 'Plain text · 2 lines');

assert.equal(clampPanelWidth(100, 1600, 1600), 360);
assert.equal(clampPanelWidth(520, 1600, 1600), 520);
assert.equal(clampPanelWidth(2000, 1200, 2000), 720); // 60% of the viewport
assert.equal(clampPanelWidth(2000, 3000, 2500), 900);
assert.equal(clampPanelWidth(800, 1400, 904), 504); // keeps 400px of chat
assert.equal(clampPanelWidth(800, 1400, 600), 360);
