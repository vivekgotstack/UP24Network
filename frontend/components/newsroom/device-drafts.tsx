'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { deviceDrafts, discardDeviceDraft, type DeviceDraft } from '@/lib/newsroom/device-drafts';
import styles from './article-admin.module.css';

export function DeviceDrafts({
  owner,
  basePath,
  articleId,
}: {
  owner: string;
  basePath: '/admin' | '/newsroom';
  articleId?: string | null;
}) {
  const [items, setItems] = useState<DeviceDraft[]>([]);
  const [discard, setDiscard] = useState<DeviceDraft | null>(null);
  useEffect(() => {
    const update = () =>
      setItems(
        deviceDrafts(owner).filter(
          (item) => articleId === undefined || item.articleId === articleId,
        ),
      );
    update();
    window.addEventListener('storage', update);
    window.addEventListener('pageshow', update);
    return () => {
      window.removeEventListener('storage', update);
      window.removeEventListener('pageshow', update);
    };
  }, [owner, articleId]);
  if (!items.length) return null;
  return (
    <section className={styles.recovery} aria-label="Draft recovery">
      <h3>Drafts on this device</h3>
      <p>
        These copies are local. Check the newsroom before resending a report if your connection
        dropped.
      </p>
      {items.map((item) => (
        <div key={item.id}>
          <div>
            <strong>
              {item.draft.title.trim() || item.draft.body.trim().slice(0, 80) || 'Untitled report'}
            </strong>
            <p>
              {new Date(item.savedAt).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>
          <Button asChild size="sm">
            <Link
              prefetch={false}
              href={`${basePath}/articles/${item.articleId ?? 'new'}?recover=${encodeURIComponent(item.id)}`}
            >
              Resume
            </Link>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setDiscard(item)}>
            Discard
          </Button>
        </div>
      ))}
      <ConfirmDialog
        open={Boolean(discard)}
        onOpenChange={(open) => {
          if (!open) setDiscard(null);
        }}
        title="Discard this local copy?"
        description="This removes the copy from this device. The newsroom report stays unchanged."
        confirmLabel="Discard copy"
        destructive
        onConfirm={() => {
          if (!discard) return;
          discardDeviceDraft(owner, discard);
          setItems((current) => current.filter((item) => item.id !== discard.id));
        }}
      />
    </section>
  );
}
