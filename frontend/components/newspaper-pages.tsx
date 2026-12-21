import { useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { copy, type SiteLocale } from '@/lib/locale';
import type { NewspaperIssue } from '@/lib/newspaper';
import { useNewspaperGestures } from './use-newspaper-gestures';
import styles from './newspaper.module.css';

export default function NewspaperPages({ issue, locale, onError, cover }: {
  issue: NewspaperIssue;
  locale: SiteLocale;
  onError: () => void;
  cover: string | null;
}) {
  const [page, setPage] = useState(1);
  const [outgoing, setOutgoing] = useState<number | null>(null);
  const [retry, setRetry] = useState({ page: 0, attempt: 0 });
  const [loaded, setLoaded] = useState<number[]>([]);
  const [failed, setFailed] = useState<number | null>(null);
  const label = copy(locale, 'पृष्ठ', 'Page');
  const ready = loaded.includes(page);
  const { stage, zoom, resize, handlers } = useNewspaperGestures(page, turn);
  const companion = outgoing ?? (ready && page < issue.pages ? page + 1 : null);

  function turn(number: number) {
    if (number < 1 || number > issue.pages || number === page) return;
    const previous = ready ? page : outgoing;
    setOutgoing(previous === number ? null : previous);
    setLoaded(loaded.filter((n) => n === number || n === previous));
    setPage(number);
  }

  return (
    <>
      <div
        className={styles.reader}
        tabIndex={0}
        role="region"
        aria-label={`${label} ${page}`}
        onKeyDown={(event) => {
          if (zoom !== 1) return;
          if (event.key === 'ArrowRight') turn(page + 1);
          if (event.key === 'ArrowLeft') turn(page - 1);
        }}
      >
        {!ready && (
          <div className={styles.message} role="status">
            {failed === page ? (
              <button onClick={() => { setFailed(null); setRetry({ page, attempt: retry.attempt + 1 }); }}>
                {copy(locale, 'पृष्ठ फिर से लोड करें', 'Retry loading page')}
              </button>
            ) : copy(locale, 'पृष्ठ लोड हो रहा है…', 'Loading page…')}
          </div>
        )}
        {(companion ? [page, companion] : [page]).map((number) => {
          const active = number === page;
          const leaving = number === outgoing;
          const attempt = retry.page === number ? retry.attempt : 0;
          const src = number === 1 && !attempt ? cover : `/media/newspaper/${issue.id}/${number}.jpg`;
          return (
            <div
              key={number}
              ref={active ? stage : undefined}
              className={styles.stage}
              hidden={!leaving && !(active && ready)}
              aria-hidden={!active}
              data-zoomed={zoom > 1}
              data-turn={leaving && ready ? (page > number ? 'forward' : 'back') : undefined}
              onAnimationEnd={leaving ? () => { setLoaded([page]); setOutgoing(null); } : undefined}
              {...(active && ready ? handlers : {})}
            >
              {src && <img
                key={attempt}
                alt={`${label} ${number}`}
                draggable={false}
                fetchPriority={active ? 'high' : 'low'}
                src={src}
                style={{ width: `${zoom * 100}%` }}
                onLoad={() => setLoaded((current) => [...current, number])}
                onError={() => { setFailed(number); onError(); }}
              />}
            </div>
          );
        })}
      </div>
      <div className={styles.tools}>
        <div>
          <button disabled={page === 1} onClick={() => turn(page - 1)}
            aria-label={copy(locale, 'पिछला पृष्ठ', 'Previous page')}><ChevronLeft /></button>
          <select value={page} aria-label={label} onChange={(event) => turn(Number(event.target.value))}>
            {Array.from({ length: issue.pages }, (_, index) => (
              <option key={index} value={index + 1}>{index + 1} / {issue.pages}</option>
            ))}
          </select>
          <button disabled={page === issue.pages} onClick={() => turn(page + 1)}
            aria-label={copy(locale, 'अगला पृष्ठ', 'Next page')}><ChevronRight /></button>
        </div>
        <div>
          <button disabled={!ready || zoom === 1} onClick={() => resize(zoom - 0.5)}
            aria-label={copy(locale, 'छोटा करें', 'Zoom out')}><Minus /></button>
          <button disabled={!ready} onClick={() => resize(1)} aria-label={copy(locale, 'पूरी चौड़ाई', 'Fit width')}>
            {Math.round(zoom * 100)}%
          </button>
          <button disabled={!ready || zoom === 6} onClick={() => resize(zoom + 0.5)}
            aria-label={copy(locale, 'बड़ा करें', 'Zoom in')}><Plus /></button>
        </div>
      </div>
    </>
  );
}
