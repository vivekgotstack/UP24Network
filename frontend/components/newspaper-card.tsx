'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog } from 'radix-ui';
import { ArrowRight, Landmark, X } from 'lucide-react';
import { brand } from '@/lib/brand';
import { copy, type SiteLocale } from '@/lib/locale';
import { editionDate, type NewspaperIssue } from '@/lib/newspaper';
import styles from './newspaper.module.css';

const loadReader = () => import('./newspaper-pages');
const NewspaperPages = dynamic(loadReader, { ssr: false });
const queryKey = ['daily-newspaper'] as const;

// Warm just the cover and reader code. A private object URL lives only for this edition.
function useCover(open: boolean, id?: string) {
  const [cover, setCover] = useState<{ id: string; url: string }>();
  const prepare = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const src = `/media/newspaper/${id}/1.jpg`;
    let objectUrl: string | undefined;
    let idle: number | undefined;
    let timer: number | undefined;

    const load = async (background: boolean) => {
      if (!prepare.current || controller.signal.aborted) return;
      prepare.current = null;
      if (background) void loadReader().catch(() => {});
      try {
        const response = await fetch(src, {
          cache: 'no-store', signal: controller.signal, priority: background ? 'low' : 'high',
        });
        if (!response.ok) throw new Error('Cover unavailable');
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setCover({ id, url: objectUrl });
      } catch {
        if (!controller.signal.aborted) setCover({ id, url: src });
      }
    };

    prepare.current = () => void load(false);
    function schedule() {
      const connection = (navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }).connection;
      if (document.hidden || connection?.saveData || connection?.effectiveType?.includes('2g')) return;
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(() => void load(true));
      else timer = window.setTimeout(() => void load(true), 1200);
    }
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
    return () => {
      prepare.current = null;
      window.removeEventListener('load', schedule);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  useEffect(() => {
    if (open) prepare.current?.();
  }, [open, id]);
  return cover && cover.id === id ? cover.url : null;
}

async function getEdition({ signal }: { signal: AbortSignal }) {
  const response = await fetch('/media/newspaper', { cache: 'no-store', signal, priority: 'low' });
  if (response.status === 204 || !response.ok) return null;
  const issue: NewspaperIssue = await response.json();
  // Use the server clock even when a reader's device clock is wrong.
  const now = Date.parse(response.headers.get('date') ?? '') || Date.now();
  const remaining = Date.parse(issue.expiresAt) - now;
  return remaining > 0 ? { issue, remaining } : null;
}

export function NewspaperCard({ locale }: { locale: SiteLocale }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data, refetch } = useQuery({
    queryKey, queryFn: getEdition, gcTime: 0, staleTime: 0,
    refetchInterval: open ? 60_000 : false,
  });
  const cover = useCover(open, data?.issue.id);
  useEffect(() => {
    if (!data) return;
    const timer = window.setTimeout(() => {
      setOpen(false);
      client.setQueryData(queryKey, null);
      void refetch();
    }, data.remaining);
    return () => window.clearTimeout(timer);
  }, [client, data, refetch]);
  if (!data) return null;
  const { issue } = data;
  const date = editionDate(issue.publishedAt, locale);
  const title = copy(locale, 'आज का ई-पेपर', 'Today’s e-paper');
  return (
    <Dialog.Root open={open} onOpenChange={(value) => {
      setOpen(value);
      if (value) void refetch();
    }}>
      <Dialog.Trigger className={styles.card}>
        <span className={styles.sheet} aria-hidden="true">
          <b>द <em>मॉर्निंग</em> एक्सप्रेस</b>
          <span><Landmark size={24} /></span>
        </span>
        <span className={styles.copy}>
          <time dateTime={issue.publishedAt}>{date}</time>
          <strong>{title}</strong>
          <span>{copy(locale, 'अंक खोलें', 'Open edition')} <ArrowRight size={17} aria-hidden /></span>
        </span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.drawer}>
          <header className={styles.header}>
            <div>
              <Dialog.Title>{brand.displayName}</Dialog.Title>
              <Dialog.Description>{title} · {date}</Dialog.Description>
            </div>
            <Dialog.Close aria-label={copy(locale, 'बंद करें', 'Close newspaper')}><X /></Dialog.Close>
          </header>
          <NewspaperPages key={issue.id} issue={issue} locale={locale} onError={refetch} cover={cover} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
