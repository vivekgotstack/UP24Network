import type { Metadata } from 'next';
import { AirQualityCityPicker } from '@/components/air-quality-city-picker';
import { SiteHeader } from '@/components/site-header';
import { getAirQuality } from '@/lib/air-quality-api';
import { aqiLocation, airQualitySource } from '@/lib/air-quality-labels';
import { copy } from '@/lib/locale';
import { getReaderLocale } from '@/lib/reader-locale';
import styles from '@/components/air-quality.module.css';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getReaderLocale();
  return {
    title: copy(locale, 'भारत का वायु गुणवत्ता सूचकांक (AQI)', 'Air Quality Index in India'),
    description: copy(
      locale,
      'उत्तर प्रदेश और देश के चुने हुए शहरों की वायु गुणवत्ता देखें।',
      'Air quality readings for selected cities across India.',
    ),
    alternates: { canonical: '/aqi-india' },
  };
}

export default async function AirQualityPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string }>;
}) {
  const [cities, params, locale] = await Promise.all([
    getAirQuality(),
    searchParams,
    getReaderLocale(),
  ]);
  const initialCity =
    cities.find(({ key }) => key === params.city) ??
    cities.find(({ aqi, stale }) => aqi != null && !stale) ??
    cities.find(({ aqi }) => aqi != null) ??
    cities[0];
  return (
    <>
      <SiteHeader compact />
      <main id="main-content" className={styles.page}>
        <header>
          <h1>{copy(locale, 'भारत की वायु गुणवत्ता', 'Air quality in India')}</h1>
          <p>
            {copy(
              locale,
              'भारत के चुने हुए शहरों की वायु गुणवत्ता US AQI पैमाने पर देखें। रीडिंग निगरानी केंद्रों या मॉडल के अनुमानों पर आधारित हैं।',
              'See air quality for selected Indian cities on the US AQI scale. Readings use ground stations or model estimates.',
            )}
          </p>
          <a className={styles.source} href={airQualitySource}>
            {copy(locale, 'डेटा स्रोत: AirLive', 'Data source: AirLive')}
          </a>
        </header>
        {initialCity ? (
          <AirQualityCityPicker
            key={initialCity.key}
            cities={cities.map((city) => aqiLocation(city, locale))}
            initialCity={initialCity.key}
            locale={locale}
          />
        ) : (
          <p className={styles.empty}>
            {copy(
              locale,
              'अभी वायु गुणवत्ता की रीडिंग उपलब्ध नहीं है।',
              'Air quality readings are unavailable right now.',
            )}
          </p>
        )}
      </main>
    </>
  );
}
