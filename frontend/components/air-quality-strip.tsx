import Link from 'next/link';
import { getAirQuality } from '@/lib/air-quality-api';
import { AirQualityReading } from '@/components/air-quality-reading';
import { aqiLocation, airQualitySource } from '@/lib/air-quality-labels';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './air-quality.module.css';

export async function AirQualityStrip({
  preferredCities,
  locale,
  headingLevel = 2,
}: {
  preferredCities: readonly string[];
  locale: SiteLocale;
  headingLevel?: 2 | 3;
}) {
  const readings = (await getAirQuality()).filter((city) => city.aqi != null && city.observedAt);
  const preferred = preferredCities.flatMap((key) => readings.filter((city) => city.key === key));
  const cities =
    preferred.length > 0
      ? preferred
      : readings
          .sort(
            (a, b) => Number(a.stale) - Number(b.stale) || Number(b.featured) - Number(a.featured),
          )
          .slice(0, 2);
  const Heading = headingLevel === 3 ? 'h3' : 'h2';

  return (
    <section
      className="edition-widget edition-air-quality"
      aria-labelledby="air-quality-strip-title"
    >
      <header className="edition-widget-heading">
        <Heading id="air-quality-strip-title">
          {copy(locale, 'वायु गुणवत्ता (AQI)', 'Air Quality (AQI)')}
        </Heading>
        <p>
          <a className={styles.source} href={airQualitySource}>
            AirLive
          </a>{' '}
          · US AQI
        </p>
      </header>
      {cities.length > 0 ? (
        <ul className={styles.locations}>
          {cities.map((city) => (
            <li key={city.key}>
              <Link href={{ pathname: '/aqi-india', query: { city: city.key } }}>
                <strong>{aqiLocation(city, locale).city}</strong>
                <AirQualityReading city={city} locale={locale} compact />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {copy(
            locale,
            'अभी शहरों की रीडिंग उपलब्ध नहीं हैं।',
            'City readings are currently unavailable.',
          )}
        </p>
      )}
      <Link className="edition-widget-link" href="/aqi-india">
        {copy(locale, 'शहरों की वायु गुणवत्ता देखें', 'View city air quality')}{' '}
        <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}
