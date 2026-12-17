'use client';

import { Tabs } from 'radix-ui';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import type { HoroscopeEdition } from '@/lib/horoscope';
import { dailyLuckyDetails, zodiacFor, zodiacSigns } from '@/lib/zodiac';
import { ZodiacArt } from '@/components/zodiac-art';
import { copy, type SiteLocale } from '@/lib/locale';

// A tab or WebView can outlive its server-rendered Indian edition.
export function RashifalRefresh({ date }: { date?: string }) {
  const router = useRouter();
  useEffect(() => {
    const retry = 10 * 60_000;
    let due = date ? Date.parse(`${date}T00:00:00+05:30`) + 86_400_000 : Date.now() + retry;
    if (!Number.isFinite(due)) return;
    let timer: number;
    function check() {
      window.clearTimeout(timer);
      if (document.hidden || !navigator.onLine) return;
      const now = Date.now();
      if (now >= due) {
        // The feed normally arrives shortly after midnight. Avoid tight retries.
        due = now + retry;
        router.refresh();
      }
      timer = window.setTimeout(check, Math.min(due - now, 86_400_000));
    }
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    window.addEventListener('online', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
      window.removeEventListener('online', check);
    };
  }, [date, router]);
  return null;
}

export function RashifalReadings({
  edition,
  locale = 'hi',
}: {
  edition: HoroscopeEdition;
  locale?: SiteLocale;
}) {
  const reducedMotion = useReducedMotion();
  const readings = zodiacSigns.flatMap((zodiac, index) => {
    const reading = edition.signs.find((sign) => sign.sign === zodiac.id);
    return reading ? [{ ...reading, lucky: dailyLuckyDetails(edition.date, index) }] : [];
  });
  const date = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    dateStyle: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(`${edition.date}T00:00:00+05:30`));

  return (
    <section
      className="rashifal-section"
      id="rashifal"
      aria-labelledby="rashifal-title"
    >
      <div className="rashifal-heading">
        <div>
          <h2 id="rashifal-title">{copy(locale, 'आज का राशिफल', 'Today’s horoscope')}</h2>
          <p className="rashifal-intro">
            {copy(locale, 'अपनी राशि चुनें।', 'Choose your zodiac sign.')}
          </p>
        </div>
        <div className="rashifal-date">
          <time dateTime={edition.date}>{date}</time>
        </div>
      </div>
      <Tabs.Root defaultValue={readings[0]?.sign ?? 'aries'} orientation="horizontal">
        <Tabs.List className="rashi-signs" aria-label={copy(locale, 'राशि चुनें', 'Choose your sign')}>
          {readings.map((sign) => (
            <Tabs.Trigger
              key={sign.sign}
              className="rashi-sign"
              value={sign.sign}
              aria-label={copy(
                locale,
                `${sign.name} राशिफल`,
                `${zodiacFor(sign.sign)?.englishName ?? sign.name} horoscope`,
              )}
            >
              <ZodiacArt sign={sign.sign} />
              <span className="rashi-sign-name">
                {copy(locale, sign.name, zodiacFor(sign.sign)?.englishName ?? sign.name)}
              </span>
              {locale === 'hi' && (
                <span className="rashi-sign-english" lang="en" aria-hidden="true">
                  {zodiacFor(sign.sign)?.englishName}
                </span>
              )}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {readings.map((sign) => (
          <Tabs.Content key={sign.sign} value={sign.sign} className="rashi-content">
            <motion.div
              className="rashi-reading"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <figure className="rashi-portrait">
                <ZodiacArt sign={sign.sign} large />
                <figcaption>
                  {locale === 'hi' && <span>{zodiacFor(sign.sign)?.motif}</span>}
                  <span lang="en">{zodiacFor(sign.sign)?.englishName}</span>
                </figcaption>
              </figure>
              <div className="rashi-copy">
                <header>
                  <h3>
                    {copy(
                      locale,
                      `${sign.name} राशिफल`,
                      zodiacFor(sign.sign)?.englishName ?? sign.name,
                    )}
                  </h3>
                </header>
                <p className="rashi-text" lang="hi">
                  {sign.reading}
                </p>
                <dl className="rashi-details">
                  <div>
                    <dt>{copy(locale, 'शुभ अंक', 'Lucky number')}</dt>
                    <dd className="rashi-lucky-number">{sign.lucky?.number ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>{copy(locale, 'शुभ रंग', 'Lucky colour')}</dt>
                    <dd>
                      {sign.lucky && (
                        <span
                          className="rashi-colour-chip"
                          style={{ backgroundColor: sign.lucky.colour.swatch }}
                          aria-hidden="true"
                        />
                      )}
                      <span lang={locale}>{sign.lucky?.colour[locale] ?? '—'}</span>
                    </dd>
                  </div>
                </dl>
              </div>
            </motion.div>
          </Tabs.Content>
        ))}
      </Tabs.Root>
      <p className="rashi-note">
        {copy(
          locale,
          'ज्योतिष परंपरा पर आधारित सामान्य मार्गदर्शन। दैनिक शुभ रंग और अंक संपादकीय सुझाव हैं।',
          'General guidance from astrological tradition. The daily lucky colour and number are editorial suggestions.',
        )}
      </p>
    </section>
  );
}
