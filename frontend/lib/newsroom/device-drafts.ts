'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { allowedMedia, emptyDraft, type Draft } from './types';
import type { ReviewSubmission } from './reviews';

export type ReviewNotes = Pick<ReviewSubmission, 'changeSummary' | 'verificationNotes'>;
export const emptyNotes: ReviewNotes = { changeSummary: '', verificationNotes: '' };

type Snapshot = {
  articleId: string | null;
  version: number | null;
  draft: Draft;
  notes: ReviewNotes;
};
export type DeviceDraft = Snapshot & { id: string; creationId?: string; savedAt: number };
const prefix = (owner: string) => `up24.report.v1.${owner}.`;

function read(owner: string, id: string): DeviceDraft | null {
  try {
    const raw = localStorage.getItem(prefix(owner) + id);
    if (!raw) return null;
    const item: DeviceDraft = JSON.parse(raw);
    // Copies saved before gallery support contain only the lead media.
    item.draft.gallery ??= [];
    if (
      item.id !== id ||
      !Number.isFinite(item.savedAt) ||
      !(item.articleId === null || /^[a-f0-9-]{36}$/i.test(item.articleId)) ||
      !(item.version === null || Number.isInteger(item.version)) ||
      !Object.keys(emptyDraft).every(
        (key) => key === 'english' || key === 'gallery' || typeof item.draft[key as keyof Draft] === 'string',
      ) ||
      !Array.isArray(item.draft.gallery) ||
      !item.draft.gallery.every(({ url, caption }) =>
        typeof caption === 'string' && typeof url === 'string' && url.startsWith('/media/') &&
        allowedMedia(url, !url.startsWith('/media/videos/'))
      ) ||
      !Object.keys(emptyDraft.english).every(
        (key) => typeof item.draft.english[key as keyof Draft['english']] === 'string',
      ) ||
      typeof item.notes.changeSummary !== 'string' ||
      typeof item.notes.verificationNotes !== 'string'
    )
      return null;
    return item;
  } catch {
    return null;
  }
}

export function recoverDraft(owner: string, articleId: string | null, id: string | null) {
  const item = id && typeof window !== 'undefined' ? read(owner, id) : null;
  return item?.articleId === articleId ? item : null;
}

export function deviceDrafts(owner: string) {
  const items: DeviceDraft[] = [];
  const start = prefix(owner);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(start)) continue;
      const item = read(owner, key.slice(start.length));
      if (item) items.push(item);
    }
  } catch {
    // Storage may be disabled. The editor warns as soon as a write fails.
  }
  return items.sort((a, b) => b.savedAt - a.savedAt);
}

export function discardDeviceDraft(owner: string, item: DeviceDraft) {
  const current = read(owner, item.id);
  if (current && current.savedAt !== item.savedAt)
    throw new Error('Another tab edited this copy. Refresh before discarding it.');
  localStorage.removeItem(prefix(owner) + item.id);
}

/** Keep incomplete reports recoverable without sending invalid drafts or replaying a publication. */
export function useDeviceDraft(
  owner: string,
  recovered: DeviceDraft | null,
  snapshot: Snapshot | null,
) {
  const stored = useRef(recovered);
  // A recovery copy may fork across tabs. Both still refer to the same new report.
  const [creationId] = useState(() => recovered?.creationId ?? recovered?.id ?? crypto.randomUUID());
  const pending = useRef<Snapshot | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState<'pending' | 'stored' | 'failed'>(
    recovered ? 'stored' : 'pending',
  );
  const [offline, setOffline] = useState(false);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (!pending.current) return Boolean(stored.current);
    try {
      const previous = stored.current;
      // Fork the local copy if another tab saved or discarded it in the meantime.
      const id =
        previous && read(owner, previous.id)?.savedAt === previous.savedAt
          ? previous.id
          : crypto.randomUUID();
      const item = { ...pending.current, id, creationId, savedAt: Date.now() };
      localStorage.setItem(prefix(owner) + id, JSON.stringify(item));
      stored.current = item;
      pending.current = null;
      setStatus('stored');
      return true;
    } catch {
      setStatus('failed');
      return false;
    }
  }, [owner, creationId]);

  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    pending.current = null;
    try {
      if (stored.current) discardDeviceDraft(owner, stored.current);
      setStatus('pending');
    } catch {
      setStatus('failed');
    }
    stored.current = null;
  }, [owner]);

  const { articleId, version, draft, notes } = snapshot ?? {};
  useLayoutEffect(() => {
    if (!draft || !notes || articleId === undefined || version === undefined) {
      clear();
      return;
    }
    pending.current = { articleId, version, draft, notes };
    // Throttle rather than resetting the timer during sustained typing.
    timer.current ??= window.setTimeout(flush, 500);
  }, [articleId, version, draft, notes, clear, flush]);

  useLayoutEffect(
    () => () => {
      flush();
    },
    [flush],
  );
  useEffect(() => {
    const connection = () => {
      setOffline(!navigator.onLine);
      flush();
    };
    const visibility = () => {
      if (document.hidden) flush();
    };
    connection();
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [flush]);
  return { status, offline, flush, clear, creationId };
}
