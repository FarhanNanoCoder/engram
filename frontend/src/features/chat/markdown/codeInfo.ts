const BIG_LINES = 20;
const BIG_CHARS = 1200;

/** Label and download extension per fence language. */
const LANGUAGES: Record<string, [label: string, extension: string]> = {
  bash: ['Bash', 'sh'],
  css: ['CSS', 'css'],
  diff: ['Diff', 'diff'],
  dockerfile: ['Dockerfile', 'dockerfile'],
  go: ['Go', 'go'],
  java: ['Java', 'java'],
  javascript: ['JavaScript', 'js'],
  json: ['JSON', 'json'],
  markdown: ['Markdown', 'md'],
  python: ['Python', 'py'],
  rust: ['Rust', 'rs'],
  sql: ['SQL', 'sql'],
  text: ['Plain text', 'txt'],
  typescript: ['TypeScript', 'ts'],
  xml: ['HTML', 'html'],
  yaml: ['YAML', 'yaml'],
};

const ALIASES: Record<string, string> = {
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  yml: 'yaml',
  html: 'xml',
  md: 'markdown',
  golang: 'go',
  rs: 'rust',
  txt: 'text',
  plaintext: 'text',
  ascii: 'text',
};

export interface CodeSnippet {
  code: string;
  /** Canonical language id; "text" when the fence names none. */
  language: string;
}

export function toSnippet(code: string, fence = ''): CodeSnippet {
  const name = fence.toLowerCase();
  return { code: code.replace(/\n$/, ''), language: ALIASES[name] ?? (name || 'text') };
}

export const languageLabel = (language: string) => LANGUAGES[language]?.[0] ?? language;

export const fileName = (language: string) => `snippet.${LANGUAGES[language]?.[1] ?? 'txt'}`;

export const lineCount = (code: string) => code.split('\n').length;

export const isBigBlock = (code: string) => lineCount(code) > BIG_LINES || code.length > BIG_CHARS;

export const blockSize = ({ code, language }: CodeSnippet) => `${languageLabel(language)} · ${lineCount(code)} lines`;

/** The opening comment of the block if it has one, else its language and size. */
export function blockTitle({ code, language }: CodeSnippet) {
  const first = code.split('\n').find((line) => line.trim())?.trim() ?? '';
  // In prose-like blocks "#" and "--" are headings and rules, not comments.
  const comment =
    language !== 'text' && language !== 'markdown' && /^(?:\/\/+|\/\*+|<!--|--\s|#(?![!\[]))\s*(.*?)\s*(?:\*\/|-->)?$/.exec(first);
  return (comment && comment[1]) || blockSize({ code, language });
}
