export const CITATION_PREFIX = '#cite-';

const CITATION_RUN = /(?:\[\d+(?:\s*,\s*\d+)*\])+/g;
// A bracket right after these is indexing (a[1], f()[0]), not a citation.
const INDEXABLE = /[\p{L}\p{N}_$\])]$/u;

interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
}

const text = (value: string): Node => ({ type: 'text', value });

function linkText(value: string, known: Set<number>): Node[] {
  const nodes: Node[] = [];
  let done = 0;
  for (const run of value.matchAll(CITATION_RUN)) {
    if (INDEXABLE.test(value.slice(0, run.index))) continue;
    for (const group of run[0].matchAll(/\[([^\]]+)\]/g)) {
      const numbers = group[1].split(',').map(Number);
      if (!numbers.every((n) => known.has(n))) continue;
      const start = run.index + group.index;
      nodes.push(text(value.slice(done, start)));
      nodes.push(...numbers.map((n) => ({ type: 'link', url: `${CITATION_PREFIX}${n}`, children: [text(`[${n}]`)] })));
      done = start + group[0].length;
    }
  }
  nodes.push(text(value.slice(done)));
  return nodes.filter((node) => node.value !== '');
}

// Code nodes hold a value, not children, so only prose text is ever rewritten.
function walk(node: Node, known: Set<number>) {
  if (!node.children || node.type === 'link' || node.type === 'linkReference') return;
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text') return linkText(child.value ?? '', known);
    walk(child, known);
    return [child];
  });
}

export function remarkCitations(indexes: number[]) {
  return () => (tree: Node) => walk(tree, new Set(indexes));
}
