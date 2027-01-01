import type { StreamEvent } from '../types/api';

export function createSseParser(onMessage: (event: string, data: string) => void) {
  let buffer = '';
  let event = '';
  let data: string[] = [];

  function line(text: string) {
    if (!text) {
      if (data.length) onMessage(event || 'message', data.join('\n'));
      event = '';
      data = [];
      return;
    }
    const colon = text.indexOf(':');
    if (colon === 0) return;
    const field = colon < 0 ? text : text.slice(0, colon);
    const value = colon < 0 ? '' : text.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }

  return (chunk: string) => {
    buffer += chunk;
    // A trailing CR may be half of a CRLF, so it waits for the next chunk.
    const held = buffer.endsWith('\r') ? '\r' : '';
    const lines = buffer.slice(0, buffer.length - held.length).split(/\r\n|\r|\n/);
    buffer = lines.pop() + held;
    lines.forEach(line);
  };
}

/** An artifact has its own `type`, so its payload is nested to keep the event name. */
export function toStreamEvent(type: string, data: string): StreamEvent {
  const payload = JSON.parse(data);
  return (type === 'artifact' ? { type, artifact: payload } : { ...payload, type }) as StreamEvent;
}
