import { UploadCloud } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useUploadDocument } from '@/hooks/useUploadDocument';
import { cn } from '@/lib/utils';
import { ALLOWED_EXTENSIONS, MAX_UPLOAD_MB, validateFile } from './fileValidation';

export function UploadDropzone() {
  const { mutateAsync } = useUploadDocument();
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const uploading = progress.total - progress.done;

  async function upload(file: File) {
    const invalid = validateFile(file);
    if (invalid) return void toast.error(`${file.name}: ${invalid}`);
    try {
      const { duplicate } = await mutateAsync(file);
      toast.success(`${file.name}: ${duplicate ? 'already indexed' : 'queued for ingestion'}`);
    } catch (error) {
      toast.error(`${file.name}: ${(error as Error).message}`);
    }
  }

  async function uploadAll(files: File[]) {
    setProgress((current) => {
      const idle = current.done === current.total;
      return { done: idle ? 0 : current.done, total: (idle ? 0 : current.total) + files.length };
    });
    for (const file of files) {
      await upload(file);
      setProgress((current) => ({ ...current, done: current.done + 1 }));
    }
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void uploadAll(Array.from(event.dataTransfer.files));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Upload documents</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <label
          className={cn(
            'hover:border-primary hover:bg-primary/5 focus-within:border-ring focus-within:ring-ring/50 flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors focus-within:ring-[3px]',
            dragging && 'border-primary bg-primary/10',
          )}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <UploadCloud className={cn('text-link size-6 transition-transform', dragging && 'scale-125')} aria-hidden="true" />
          <strong className="text-sm font-semibold">Drop files here or browse</strong>
          <span className="text-muted-foreground text-xs">
            PDF, Markdown, text and source code, up to {MAX_UPLOAD_MB} MB
          </span>
          <input
            type="file"
            multiple
            className="sr-only"
            accept={ALLOWED_EXTENSIONS.join(',')}
            onChange={(event) => {
              void uploadAll(Array.from(event.target.files ?? []));
              event.target.value = '';
            }}
          />
        </label>
        <div aria-live="polite">
          {uploading > 0 && (
            <div className="text-muted-foreground flex flex-col gap-1 text-xs">
              <span>Uploading {uploading} file(s)</span>
              <Progress value={(progress.done / progress.total) * 100} aria-label="Upload progress" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
