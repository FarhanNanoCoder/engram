export const CITATION_PREFIX = '#cite-';

const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;
const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\](?![(:])/g;

export function linkCitations(markdown: string, indexes: number[]): string {
  const known = new Set(indexes);
  return markdown
    .split(CODE)
    .map((part, position) => {
      if (position % 2 === 1) return part;
      return part.replace(CITATION, (match, group: string) => {
        const numbers = group.split(',').map(Number);
        if (!numbers.every((n) => known.has(n))) return match;
        return numbers.map((n) => `[\\[${n}\\]](${CITATION_PREFIX}${n})`).join('');
      });
    })
    .join('');
}
