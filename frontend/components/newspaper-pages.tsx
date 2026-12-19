import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { copy, type SiteLocale } from '@/lib/locale';
import type { NewspaperIssue } from '@/lib/newspaper';
import styles from './newspaper.module.css';

export default function NewspaperPages({ issue, locale, onError }: {
  issue: NewspaperIssue;
  locale: SiteLocale;
  onError: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<number[]>([]);
  const [failed, setFailed] = useState<number | null>(null);
  const label = copy(locale, 'पृष्ठ', 'Page');
  const ready = loaded.includes(page);
  const next = ready && page < issue.pages;

  function turn(number: number) {
    if (number < 1 || number > issue.pages || number === page) return;
    setLoaded(loaded.filter((n) => n === number));
    setPage(number);
    stage.current?.scrollTo(0, 0);
  }

  function resize(value: number) {
    const view = stage.current;
    if (!view) return;
    const factor = value / zoom;
    const left = (view.scrollLeft + view.clientWidth / 2) * factor - view.clientWidth / 2;
    const top = (view.scrollTop + view.clientHeight / 2) * factor - view.clientHeight / 2;
    setZoom(value);
    requestAnimationFrame(() => view.scrollTo(left, top));
  }

  return (
    <>
      <div
        className={styles.stage}
        ref={stage}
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
              <button onClick={() => { setFailed(null); setAttempt(attempt + 1); }}>
                {copy(locale, 'पृष्ठ फिर से लोड करें', 'Retry loading page')}
              </button>
            ) : copy(locale, 'पृष्ठ लोड हो रहा है…', 'Loading page…')}
          </div>
        )}
        {(next ? [page, page + 1] : [page]).map((number) => (
          // Keep the prefetched page mounted when turning forward, without caching an archive.
          <img
            key={`${number}-${attempt}`}
            hidden={number !== page || !ready}
            alt={`${label} ${number}`}
            fetchPriority={number === page ? 'high' : 'low'}
            src={`/media/newspaper/${issue.id}/${number}.jpg`}
            style={{ width: `${zoom * 100}%` }}
            onLoad={() => setLoaded((current) => [...current, number])}
            onError={() => { setFailed(number); onError(); }}
          />
        ))}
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
          <button disabled={zoom === 1} onClick={() => resize(zoom - 0.5)}
            aria-label={copy(locale, 'छोटा करें', 'Zoom out')}><Minus /></button>
          <button onClick={() => resize(1)} aria-label={copy(locale, 'पूरी चौड़ाई', 'Fit width')}>
            {zoom * 100}%
          </button>
          <button disabled={zoom === 6} onClick={() => resize(zoom + 0.5)}
            aria-label={copy(locale, 'बड़ा करें', 'Zoom in')}><Plus /></button>
        </div>
      </div>
    </>
  );
}
