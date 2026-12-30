import { useState, type DragEvent } from 'react';
import { Card } from '../../components/ui/Card/Card';
import { Spinner } from '../../components/ui/Spinner/Spinner';
import { useUploadDocument } from '../../hooks/useUploadDocument';
import { ALLOWED_EXTENSIONS, MAX_UPLOAD_MB, validateFile } from './fileValidation';
import styles from './UploadDropzone.module.css';

export function UploadDropzone() {
  const { mutateAsync } = useUploadDocument();
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [notices, setNotices] = useState<string[]>([]);

  async function upload(file: File) {
    const invalid = validateFile(file);
    if (invalid) return `${file.name}: ${invalid}`;
    try {
      const { duplicate } = await mutateAsync(file);
      return `${file.name}: ${duplicate ? 'already indexed' : 'queued for ingestion'}`;
    } catch (error) {
      return `${file.name}: ${(error as Error).message}`;
    }
  }

  async function uploadAll(files: File[]) {
    setNotices([]);
    setUploading((count) => count + files.length);
    for (const file of files) {
      const notice = await upload(file);
      setNotices((current) => [...current, notice]);
      setUploading((count) => count - 1);
    }
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void uploadAll(Array.from(event.dataTransfer.files));
  }

  return (
    <Card>
      <h2>Upload documents</h2>
      <label
        className={`${styles.zone} ${dragging ? styles.dragging : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <strong>Drop files here or browse</strong>
        <span className="muted">PDF, Markdown, text and source code, up to {MAX_UPLOAD_MB} MB</span>
        <input
          type="file"
          multiple
          className="visually-hidden"
          accept={ALLOWED_EXTENSIONS.join(',')}
          onChange={(event) => {
            void uploadAll(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
      </label>
      <div aria-live="polite">
        {uploading > 0 && <Spinner label={`Uploading ${uploading} file(s)`} />}
        {notices.map((notice, position) => (
          <div key={position} className="muted">
            {notice}
          </div>
        ))}
      </div>
    </Card>
  );
}
