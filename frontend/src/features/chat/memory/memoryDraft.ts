import type { ThreadMemoryUpdate } from '../../../types/api';

/** The editable fields, trimmed and without blank entries: what Save sends. */
export function cleanDraft({ summary, facts, decisions, open }: ThreadMemoryUpdate): ThreadMemoryUpdate {
  const lines = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);
  return {
    summary: summary.trim(),
    facts: facts
      .map(({ text, source_message_id }) => ({ text: text.trim(), source_message_id }))
      .filter((fact) => fact.text),
    decisions: lines(decisions),
    open: lines(open),
  };
}

export const isChanged = (saved: ThreadMemoryUpdate, draft: ThreadMemoryUpdate) =>
  JSON.stringify(cleanDraft(saved)) !== JSON.stringify(cleanDraft(draft));
