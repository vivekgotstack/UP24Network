'use client';

import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { textLanguage } from '@/lib/language';
import { copy, type SiteLocale } from '@/lib/locale';
import { breakingNewsSection, sectionHref, sectionTitle } from '@/lib/sections';

export function BreakingNewsTicker({
  headlines,
  locale,
}: {
  headlines: { text: string; href?: string }[];
  locale: SiteLocale;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const firstGroup = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState({ step: 0, copies: 0 });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const container = viewport.current;
    const item = firstGroup.current;
    if (!container || !item) return;
    function measure() {
      if (!container || !item) return;
      const step = item.getBoundingClientRect().width;
      const copies = step ? Math.ceil(container.clientWidth / step) : 0;
      setLayout((previous) =>
        previous.step === step && previous.copies === copies ? previous : { step, copies },
      );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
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
      <div className="edition-ticker-window" ref={viewport}>
        <span
          className="edition-ticker-track"
          data-moving={layout.copies > 0}
          style={
            {
              '--ticker-distance': `${-layout.step}px`,
              '--ticker-duration': `${layout.step / 46}s`,
            } as CSSProperties
          }
        >
          {Array.from({ length: layout.copies + 1 }, (_, index) => (
            <span
              key={index}
              className="edition-ticker-group"
              ref={index === 0 ? firstGroup : undefined}
              aria-hidden={index > 0 ? true : undefined}
            >
              {headlines.map(({ text, href }) => (
                <span className="edition-ticker-item" key={href ?? text}>
                  <Link href={href ?? section} tabIndex={index > 0 ? -1 : undefined}>
                    <bdi lang={textLanguage(text)}>{text}</bdi>
                  </Link>
                </span>
              ))}
            </span>
          ))}
        </span>
      </div>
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
