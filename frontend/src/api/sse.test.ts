import assert from 'node:assert/strict';
import { createSseParser } from './sse.ts';

function parse(...chunks: string[]) {
  const seen: [string, string][] = [];
  const push = createSseParser((event, data) => seen.push([event, data]));
  chunks.forEach(push);
  return seen;
}

assert.deepEqual(parse('event: answer\ndata: {"delta":"a"}\n\n'), [['answer', '{"delta":"a"}']]);
assert.deepEqual(parse('eve', 'nt: answer\nda', 'ta: x\n', '\n'), [['answer', 'x']]);
assert.deepEqual(parse(': ping\n\n', 'data: a\n: ping\ndata: b\n\n'), [['message', 'a\nb']]);
assert.deepEqual(parse('event: done\r\ndata: 1\r\n\r\n'), [['done', '1']]);
assert.deepEqual(parse('event: done\r', '\ndata: 1\r', '\n\r', '\n'), [['done', '1']]);
assert.deepEqual(parse('data: a\n\ndata: b\n\n').length, 2);
assert.deepEqual(parse('data: unfinished\n'), []);
const whole = 'event: thinking\r\ndata: {"delta":"é"}\r\n\r\n: ping\r\n\r\n';
assert.deepEqual(parse(...whole), parse(whole));
