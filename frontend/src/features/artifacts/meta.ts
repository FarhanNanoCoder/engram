import { CodeXml, FileCode2, FileText, Image, Workflow, type LucideIcon } from 'lucide-react';
import type { ArtifactType } from '../../types/api';
import { languageLabel, toSnippet } from '../chat/markdown/codeInfo';

const TYPES: Record<ArtifactType, [label: string, icon: LucideIcon]> = {
  html: ['HTML', CodeXml],
  svg: ['SVG', Image],
  mermaid: ['Diagram', Workflow],
  markdown: ['Document', FileText],
  code: ['Code', FileCode2],
};

export const artifactIcon = (type: ArtifactType) => TYPES[type].at(1) as LucideIcon;

export const artifactLabel = (type: ArtifactType, language: string | null) =>
  type === 'code' && language ? languageLabel(toSnippet('', language).language) : TYPES[type][0];
