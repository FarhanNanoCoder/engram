export const ALLOWED_EXTENSIONS = [
  '.pdf', '.md', '.markdown', '.txt', '.py', '.js', '.ts', '.tsx', '.jsx', '.go', '.java', '.rs', '.rb',
  '.php', '.cs', '.cpp', '.c', '.h', '.kt', '.swift', '.scala', '.sql', '.yaml', '.yml', '.json', '.toml',
];
export const MAX_UPLOAD_MB = 20;

export function validateFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((extension) => name.endsWith(extension))) return 'unsupported file type';
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `larger than ${MAX_UPLOAD_MB} MB`;
  if (file.size === 0) return 'file is empty';
  return null;
}
