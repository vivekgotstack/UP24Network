'use client';

import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { textLanguage } from '@/lib/language';
import { copy, type SiteLocale } from '@/lib/locale';
import { breakingNewsSection, sectionHref, sectionTitle } from '@/lib/sections';

export function BreakingNewsTicker({
  text,
  articleHref,
  locale,
}: {
  text: string;
  articleHref?: string;
  locale: SiteLocale;
}) {
  const viewport = useRef<HTMLAnchorElement>(null);
  const message = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState({ step: 0, copies: 0 });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const link = viewport.current;
    const item = message.current;
    if (!link || !item) return;
    function measure() {
      if (!link || !item) return;
      const step = item.getBoundingClientRect().width;
      const copies = step ? Math.ceil(link.clientWidth / step) : 0;
      setLayout((previous) =>
        previous.step === step && previous.copies === copies ? previous : { step, copies },
      );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(link);
    observer.observe(item);
    return () => observer.disconnect();
  }, []);

  const section = sectionHref(breakingNewsSection.name);
  const label = sectionTitle(breakingNewsSection.name, locale);
  const motionLabel = paused
    ? copy(locale, 'खबर चलाएँ', 'Resume ticker')
    : copy(locale, 'खबर रोकें', 'Pause ticker');

  return (
    <section className="edition-ticker" aria-label={label} data-paused={paused}>
      <Link className="edition-ticker-label" href={section}>
        {label}
      </Link>
      <Link href={articleHref ?? section} className="edition-ticker-window" ref={viewport}>
        <span
          className="edition-ticker-track"
          data-moving={layout.copies > 0}
          lang={textLanguage(text)}
          style={
            {
              '--ticker-distance': `${-layout.step}px`,
              '--ticker-duration': `${layout.step / 46}s`,
            } as CSSProperties
          }
        >
          <bdi ref={message}>{text}</bdi>
          {Array.from({ length: layout.copies }, (_, index) => (
            <bdi key={index} aria-hidden="true">
              {text}
            </bdi>
          ))}
        </span>
      </Link>
      {layout.copies > 0 && (
        <button
          className="edition-ticker-control"
          type="button"
          aria-label={motionLabel}
          title={motionLabel}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
        </button>
      )}
    </section>
  );
}
