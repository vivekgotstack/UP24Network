import Link from 'next/link';
import { getHoroscope } from '@/lib/horoscope';
import { RashifalReadings, RashifalRefresh } from '@/components/rashifal-readings';
import { ZodiacArt } from '@/components/zodiac-art';
import { articleDate } from '@/lib/articles';
import { copy, type SiteLocale } from '@/lib/locale';
import { getReaderLocale } from '@/lib/reader-locale';
import { zodiacFor, zodiacSigns } from '@/lib/zodiac';

export async function RashifalSection({ showEmpty = false }: { showEmpty?: boolean }) {
  const [edition, locale] = await Promise.all([getHoroscope(), getReaderLocale()]);
  return (
    <>
      <RashifalRefresh date={edition?.date} />
      {edition ? (
        <RashifalReadings edition={edition} locale={locale} />
      ) : showEmpty && (
        <section className="empty-state">
          <h2>
            {copy(locale, 'आज का राशिफल अभी उपलब्ध नहीं है।', 'Today’s horoscope is unavailable.')}
          </h2>
          <p>{copy(locale, 'नया संस्करण यहाँ दिखाई देगा।', 'The new edition will appear here.')}</p>
        </section>
      )}
    </>
  );
}

export async function RashifalCard({
  locale,
  headingLevel = 2,
}: {
  locale: SiteLocale;
  headingLevel?: 2 | 3;
}) {
  const edition = await getHoroscope();
  const reading = edition?.signs.find((sign) => sign.reading.trim() && zodiacFor(sign.sign));
  const zodiac = reading && zodiacFor(reading.sign);
  const Heading = headingLevel === 3 ? 'h3' : 'h2';

  return (
    <section className="edition-widget edition-rashifal" aria-labelledby="edition-rashifal-title">
      <RashifalRefresh date={edition?.date} />
      <header className="edition-widget-heading">
        <Heading id="edition-rashifal-title">
          {copy(locale, 'आज का राशिफल', 'Daily Rashifal')}
        </Heading>
        {edition && (
          <p>
            <time dateTime={edition.date}>{articleDate(edition.date, locale)}</time>
          </p>
        )}
      </header>
      <div className="edition-rashifal-preview">
        <ZodiacArt sign={zodiac?.id ?? zodiacSigns[0].id} />
        {reading && zodiac ? (
          <div>
            <strong>{copy(locale, reading.name, zodiac.englishName)}</strong>
            <p className="edition-rashifal-excerpt" lang="hi">
              {reading.reading}
            </p>
          </div>
        ) : (
          <p>
            {copy(
              locale,
              'आज की राशियों का राशिफल अभी उपलब्ध नहीं है।',
              'Today’s readings are currently unavailable.',
            )}
          </p>
        )}
      </div>
      <Link className="edition-widget-link" href="/section/rashifal">
        {copy(locale, 'सभी 12 राशियों का राशिफल', 'Explore all 12 zodiac signs')}{' '}
        <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}
