import type { AirQualityCity } from '@/lib/air-quality-api';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './air-quality.module.css';

export const aqiBands = [
  { max: 50, range: '0–50', label: 'अच्छी', english: 'Good', color: styles.good },
  { max: 100, range: '51–100', label: 'मध्यम', english: 'Moderate', color: styles.moderate },
  {
    max: 150,
    range: '101–150',
    label: 'संवेदनशील लोगों के लिए अस्वस्थ',
    english: 'Unhealthy for sensitive groups',
    color: styles.sensitive,
  },
  { max: 200, range: '151–200', label: 'अस्वस्थ', english: 'Unhealthy', color: styles.unhealthy },
  {
    max: 300,
    range: '201–300',
    label: 'बहुत अस्वस्थ',
    english: 'Very unhealthy',
    color: styles.veryUnhealthy,
  },
  { max: Infinity, range: '301+', label: 'खतरनाक', english: 'Hazardous', color: styles.hazardous },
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

export function AirQualityReading({
  city,
  compact = false,
  locale,
}: {
  city: AirQualityCity;
  compact?: boolean;
  locale: SiteLocale;
}) {
  const { aqi, observedAt, stale } = city;
  if (aqi == null || !observedAt)
    return (
      <span className={styles.unavailable}>
        {copy(locale, 'रीडिंग उपलब्ध नहीं', 'Reading unavailable')}
      </span>
    );
  const band = aqiBands.find(({ max }) => aqi <= max) ?? aqiBands[aqiBands.length - 1];
  return (
    <span className={styles.reading} data-compact={compact || undefined}>
      <strong className={`${styles.range} ${styles.value} ${band.color}`}>{aqi} US AQI</strong>
      <span>{copy(locale, band.label, band.english)}</span>
      <span className={styles.time}>
        {stale
          ? copy(locale, 'पिछली रीडिंग · ', 'Previous reading · ')
          : copy(locale, 'अपडेट · ', 'Updated · ')}
        <time dateTime={observedAt}>{observedTime[locale].format(new Date(observedAt))} IST</time>
      </span>
    </span>
  );
}
