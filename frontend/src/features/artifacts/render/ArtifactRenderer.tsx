import { AnswerMarkdown } from '@/features/chat/AnswerMarkdown';
import { toSnippet } from '@/features/chat/markdown/codeInfo';
import { CodeView } from '@/features/chat/markdown/CodeView';
import type { ArtifactType } from '@/types/api';
import { ArtifactFrame } from './ArtifactFrame';
import { htmlDocument, svgDocument } from './documents';
import { MermaidDiagram } from './MermaidDiagram';

interface Props {
  artifact: { type: ArtifactType; language: string | null; content: string; title: string };
  mode: 'preview' | 'code';
}

const SOURCE_LANGUAGE = { html: 'html', svg: 'xml', mermaid: 'text', markdown: 'markdown' };

/** Fills its parent; the parent sets the height. */
export function ArtifactRenderer({ artifact: { type, language, content, title }, mode }: Props) {
  if (mode === 'code' || type === 'code') {
    const snippet = toSnippet(content, type === 'code' ? (language ?? '') : SOURCE_LANGUAGE[type]);
    return <CodeView key={content} {...snippet} lineNumbers className="h-full content-start items-start" />;
  }
  if (type === 'html') return <ArtifactFrame key={content} title={title} srcdoc={htmlDocument(content)} sandbox="allow-scripts" />;
  if (type === 'svg') return <ArtifactFrame title={title} srcdoc={svgDocument(content)} sandbox="" />;
  if (type === 'mermaid') return <MermaidDiagram key={content} source={content} title={title} />;
  return (
    <div className="h-full overflow-auto p-5 text-sm">
      {/* "streaming" keeps big code blocks inline instead of opening over this panel. */}
      <AnswerMarkdown content={content} citationIndexes={[]} streaming onCite={() => {}} />
    </div>
  );
}
