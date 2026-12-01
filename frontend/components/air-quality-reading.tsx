import type { AirQualityCity } from '@/lib/air-quality-api';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './air-quality.module.css';

export const aqiBands = [
  { range: '0–50', label: 'अच्छी', english: 'Good', color: styles.good },
  { range: '51–100', label: 'संतोषजनक', english: 'Satisfactory', color: styles.satisfactory },
  { range: '101–200', label: 'मध्यम', english: 'Moderate', color: styles.moderate },
  { range: '201–300', label: 'खराब', english: 'Poor', color: styles.poor },
  { range: '301–400', label: 'बहुत खराब', english: 'Very poor', color: styles.veryPoor },
  { range: '401–500', label: 'गंभीर', english: 'Severe', color: styles.severe },
];

const timeOptions = {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
} as const;
const observedTime = {
  hi: new Intl.DateTimeFormat('hi-IN', timeOptions),
  en: new Intl.DateTimeFormat('en-IN', timeOptions),
};

export function ObservationTime({
  observedAt,
  stale,
  locale,
}: {
  observedAt: string;
  stale: boolean;
  locale: SiteLocale;
}) {
  return (
    <span className={styles.time}>
      {stale && copy(locale, 'पिछली रीडिंग · ', 'Previous reading · ')}
      <time dateTime={observedAt}>{observedTime[locale].format(new Date(observedAt))} IST</time>
    </span>
  );
}

export function AirQualityReading({
  city,
  compact = false,
  locale,
}: {
  city: AirQualityCity;
  compact?: boolean;
  locale: SiteLocale;
}) {
  const { observedAt, stale, stations } = city;
  if (observedAt === null)
    return (
      <span className={styles.unavailable}>
        {copy(locale, 'रीडिंग उपलब्ध नहीं', 'Reading unavailable')}
      </span>
    );
  return (
    <span className={styles.reading} data-compact={compact || undefined}>
      <strong>{compact
        ? copy(locale, `${stations.length} निगरानी केंद्र`, `${stations.length} monitoring ${stations.length === 1 ? 'station' : 'stations'}`)
        : copy(locale, 'राष्ट्रीय AQI उपलब्ध नहीं', 'National AQI unavailable')}</strong>
      <ObservationTime observedAt={observedAt} stale={stale} locale={locale} />
    </span>
  );
}
