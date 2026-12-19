'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useSession, useNewsroomResource } from '@/lib/session';
import { cms } from '@/lib/cms';
import { uploadVideo, type NewsVideo, type VideoPage } from '@/lib/newsroom/videos';
import styles from './video-library.module.css';
import { Button } from '@/components/ui/button';

export function VideoUpload({
  onReady,
  onQueued,
  onBusyChange,
  label = 'Upload a video',
  disabled = false,
  keepInLibrary = false,
  libraryAvailability,
}: {
  onReady?: (video: NewsVideo) => void;
  onQueued?: () => void;
  disabled?: boolean;
  keepInLibrary?: boolean;
  onBusyChange?: (busy: boolean) => void;
  label?: string;
  libraryAvailability?: Pick<VideoPage, 'processingAvailable' | 'maxUploadBytes'> | null;
}) {
  const session = useSession();
  const availability = useNewsroomResource<VideoPage>(
    session.data,
    'admin/videos?page=1&size=1',
    !!session.data?.newsroomAccess && libraryAvailability === undefined,
  );
  const limits = libraryAvailability === undefined ? availability.data : libraryAvailability;
  const [video, setVideo] = useState<NewsVideo | null>(null),
    [progress, setProgress] = useState<number | null>(null),
    [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const processing = video?.state === 'QUEUED' || video?.state === 'PROCESSING';
  const busy = progress !== null || (processing && !paused);
  const callbacks = useRef({ onReady, onQueued, onBusyChange });
  useLayoutEffect(() => {
    callbacks.current = { onReady, onQueued, onBusyChange };
  });
  const abort = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => abort.current?.abort(), []);
  useLayoutEffect(() => {
    if (!busy) return;
    callbacks.current.onBusyChange?.(true);
    return () => callbacks.current.onBusyChange?.(false);
  }, [busy]);
  useLayoutEffect(() => {
    if (!processing || paused) return;
    const controller = new AbortController();
    // Schedule the next check only after the previous request has returned.
    const timer = window.setTimeout(async () => {
      try {
        const next = await cms<NewsVideo>(`admin/videos/${video.id}`, 'GET', undefined, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setVideo(next);
        if (next.state === 'READY') callbacks.current.onReady?.(next);
      } catch (reason) {
        if (controller.signal.aborted) return;
        setPaused(true);
        setError(reason instanceof Error ? reason.message : 'Video status could not be loaded.');
      }
    }, 5000);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [processing, paused, video]);
  return (
    <div className={styles.upload} aria-busy={busy}>
      <label>
        {label}
        <input
          type="file"
          accept="video/mp4,video/quicktime,.mp4,.mov"
          disabled={disabled || busy || !limits?.processingAvailable}
          onChange={async (event) => {
            const input = event.currentTarget,
              file = input.files?.[0];
            if (!file) return;
            setError('');
            setPaused(false);
            setVideo(null);
            setProgress(0);
            const controller = new AbortController();
            abort.current = controller;
            try {
              if (file.size > (limits?.maxUploadBytes ?? 250 * 1024 * 1024))
                throw new Error('Choose a video within the displayed upload limit.');
              const next = await uploadVideo(
                file,
                setProgress,
                keepInLibrary,
                controller.signal,
                setVideo,
              );
              if (controller.signal.aborted) {
                setVideo(null);
                setError('Video selection cancelled.');
                return;
              }
              setVideo(next);
              callbacks.current.onQueued?.();
              if (next.state === 'READY') callbacks.current.onReady?.(next);
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : 'Video upload failed.');
            } finally {
              setProgress(null);
              input.value = '';
              abort.current = null;
            }
          }}
        />
      </label>
      <p className="field-help">
        MP4/MOV · up to {Math.round((limits?.maxUploadBytes ?? 250 * 1024 * 1024) / 1048576)} MiB ·
        15 minutes. The playback copy keeps the original framing. The original stays private.
      </p>
      {limits && !limits.processingAvailable && (
        <p className="field-help">
          Video processing is unavailable. Configure ffmpeg and ffprobe on the server. Docker
          includes both tools.
        </p>
      )}
      {progress !== null && (
        <>
          <progress max={100} value={progress} aria-label="Video upload progress" />
          <p role="status">Uploading video… {progress}%</p>
        </>
      )}
      {progress !== null && (
        <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>
          Cancel transfer
        </Button>
      )}
      {video?.state === 'UPLOADING' && progress === null && (
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            try {
              await cms(`admin/videos/${video.id}`, 'DELETE');
              setVideo((current) => (current?.id === video.id ? null : current));
              setError('');
              if (libraryAvailability === undefined) await availability.refetch();
              else onQueued?.();
            } catch (reason) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : 'Upload reservation could not be discarded.',
              );
            }
          }}
        >
          Discard unfinished upload
        </Button>
      )}
      {processing && !paused && (
        <>
          <p role="status">
            {video.state === 'QUEUED'
              ? 'Video queued for processing.'
              : 'Preparing the playback copy…'}{' '}
            You can continue editing while this runs.
          </p>
          <Button type="button" variant="outline" onClick={() => setPaused(true)}>
            Stop waiting
          </Button>
        </>
      )}
      {processing && paused && (
        <>
          <p role="status">
            Processing continues in the background.
            {onReady && ' Resume checking to add this video to the report.'}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => {
              setError('');
              setPaused(false);
            }}
          >
            Resume checking
          </Button>
        </>
      )}
      {video?.state === 'READY' && <p role="status">Video ready.</p>}
      {(error || video?.error || video?.state === 'FAILED' || availability.error) && (
        <p className="inline-error" role="alert">
          {error || video?.error || availability.error?.message || 'Video processing failed.'}
        </p>
      )}
    </div>
  );
}
