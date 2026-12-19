'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { uploadPhotograph, type MediaAsset } from '@/lib/newsroom/media';

type MediaUploadProps = {
  disabled?: boolean;
  keepInLibrary?: boolean;
  onBusyChange?: (busy: boolean) => void;
} & (
  | { maxFiles?: never; onUploaded: (asset: MediaAsset) => void }
  | { maxFiles: number; onBatchUploaded: (assets: MediaAsset[]) => void }
);

export function MediaUpload(props: MediaUploadProps) {
  const { maxFiles, disabled, keepInLibrary = false } = props;
  const batch = maxFiles !== undefined;
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  useLayoutEffect(
    () => () => {
      if (!abort.current) return;
      abort.current.abort();
      abort.current = null;
      latest.current.onBusyChange?.(false);
    },
    [],
  );

  async function upload(files: File[]) {
    if (!files.length || abort.current) return;
    if (batch && files.length > maxFiles) {
      setError(`Choose up to ${maxFiles} more ${maxFiles === 1 ? 'photograph' : 'photographs'}.`);
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    props.onBusyChange?.(true);
    setError('');
    const assets: MediaAsset[] = [];
    const errors: string[] = [];
    try {
      // Keep selection order and avoid uploading every large file at once.
      for (const [index, file] of files.entries()) {
        if (controller.signal.aborted) break;
        setProgress(
          batch ? `Saving photograph ${index + 1} of ${files.length}…` : 'Optimizing and saving…',
        );
        try {
          if (file.size > 12 * 1024 * 1024)
            throw new Error('Choose a photograph smaller than 12 MB.');
          const asset = await uploadPhotograph(file, keepInLibrary, controller.signal);
          if (!controller.signal.aborted) assets.push(asset);
        } catch (reason) {
          if (controller.signal.aborted) break;
          const message = reason instanceof Error ? reason.message : 'Upload failed.';
          errors.push(batch ? `${file.name} — ${message}` : message);
        }
      }
      if (abort.current !== controller) return;
      if (controller.signal.aborted) errors.push('Upload cancelled.');
      setError(errors.join(' '));
      if (assets.length) {
        const current = latest.current;
        if ('onBatchUploaded' in current) current.onBatchUploaded(assets);
        else current.onUploaded(assets[0]);
      }
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setProgress('');
        latest.current.onBusyChange?.(false);
      }
    }
  }

  return (
    <div className="media-upload" aria-busy={!!progress}>
      <label>
        {batch ? 'Upload gallery photographs' : 'Upload a photograph'}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple={batch}
          disabled={disabled || !!progress}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void upload(files);
          }}
        />
      </label>
      <p className="field-help" role="status">
        {progress ||
          (batch
            ? 'Select one or more photographs, up to 12 MB each.'
            : 'Photographs are optimized as WebP, kept in full proportions and stored once.')}
      </p>
      {progress && (
        <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>
          Cancel upload
        </Button>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
