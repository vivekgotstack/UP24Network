'use client';
import { useState } from 'react';
import { uploadPhotograph, type MediaAsset } from '@/lib/newsroom/media';

export function MediaUpload({
  onUploaded,
  disabled = false,
  keepInLibrary = false,
  onBusyChange,
}: {
  onUploaded: (asset: MediaAsset) => void;
  disabled?: boolean;
  keepInLibrary?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <div className="media-upload" aria-busy={busy}>
      <label>
        Upload a photograph
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          disabled={disabled || busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setBusy(true);
            onBusyChange?.(true);
            setError('');
            try {
              if (file.size > 12 * 1024 * 1024)
                throw new Error('Choose a photograph smaller than 12 MB.');
              onUploaded(await uploadPhotograph(file, keepInLibrary));
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : 'Upload failed.');
            } finally {
              setBusy(false);
              onBusyChange?.(false);
              event.target.value = '';
            }
          }}
        />
      </label>
      <p className="field-help">
        {busy
          ? 'Optimizing and saving…'
          : 'Photographs are optimized as WebP, kept in full proportions and stored once.'}
      </p>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
