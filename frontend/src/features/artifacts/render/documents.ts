import type { ArtifactType } from '../../../types/api';
import { fileName, toSnippet } from '../../chat/markdown/codeInfo.ts';

const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com",
  "style-src 'unsafe-inline' https:",
  'img-src data: https:',
  'font-src https: data:',
].join('; ');

const HEAD = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">`;

const graphicStyle = (scheme: string) =>
  `<style>:root{color-scheme:${scheme}}html,body{margin:0;height:100%}body{display:grid;place-items:center;padding:16px;box-sizing:border-box}svg{max-width:100%;max-height:100%;height:auto}</style>`;

/** The policy goes before any of the artifact, so nothing in it can load ahead of it. */
export const htmlDocument = (html: string) => `${HEAD}${html}`;

export const svgDocument = (svg: string, scheme: 'light' | 'dark' = 'light') => `${HEAD}${graphicStyle(scheme)}${svg}`;

const escapeAttribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Page for "Open in new tab". A blob URL runs in the app's origin, so the artifact
 * must stay inside a sandboxed frame there too.
 */
export const wrapperDocument = (title: string, srcdoc: string, sandbox: string) =>
  `<!doctype html><meta charset="utf-8"><title>${escapeAttribute(title)}</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block;background:#fff}</style><iframe sandbox="${sandbox}" srcdoc="${escapeAttribute(srcdoc)}"></iframe>`;

const EXTENSIONS = { html: 'html', svg: 'svg', mermaid: 'mmd', markdown: 'md' };

export function downloadName(title: string, type: ArtifactType, language: string | null) {
  const stem = title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'artifact';
  if (type !== 'code') return `${stem}.${EXTENSIONS[type]}`;
  const extension = fileName(toSnippet('', language ?? '').language).split('.')[1];
  return `${stem}.${extension}`;
}
