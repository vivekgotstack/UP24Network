import Link from 'next/link';
import { getHoroscope } from '@/lib/horoscope';
import { RashifalReadings } from '@/components/rashifal-readings';
import { copy } from '@/lib/locale';
import { getReaderLocale } from '@/lib/reader-locale';

export async function RashifalSection({
  showEmpty = false,
  teaser = false,
}: {
  showEmpty?: boolean;
  teaser?: boolean;
}) {
  const [edition, locale] = await Promise.all([getHoroscope(), getReaderLocale()]);
  if (!edition)
    return showEmpty ? (
      <section className="empty-state">
        <h2>
          {copy(locale, 'आज का राशिफल अभी उपलब्ध नहीं है।', 'Today’s horoscope is unavailable.')}
        </h2>
        <p>{copy(locale, 'नया संस्करण यहाँ दिखाई देगा।', 'The new edition will appear here.')}</p>
      </section>
    ) : null;
  if (teaser) {
    return (
      <section className="edition-rashifal" aria-labelledby="edition-rashifal-title">
        <h2 id="edition-rashifal-title">{copy(locale, 'आज का राशिफल', 'Daily Rashifal')}</h2>
        <Link href="/section/rashifal">
          {copy(locale, 'सभी 12 राशियों का राशिफल', 'Read all 12 signs')} <span aria-hidden="true">→</span>
        </Link>
      </section>
    );
  }
  return <RashifalReadings edition={edition} locale={locale} />;
}
