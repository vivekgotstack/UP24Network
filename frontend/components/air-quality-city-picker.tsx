'use client';

import { useState } from 'react';
import type { AirQualityCity } from '@/lib/air-quality-api';
import { AirQualityReading, ObservationTime, aqiBands } from '@/components/air-quality-reading';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './air-quality.module.css';

export function AirQualityCityPicker({
  cities,
  initialCity,
  asOf,
  locale,
}: {
  cities: AirQualityCity[];
  initialCity: string;
  asOf: number;
  locale: SiteLocale;
}) {
  const [selected, setSelected] = useState(initialCity);
  const city = cities.find((entry) => entry.key === selected) ?? cities[0];
  const groups = new Map<string, AirQualityCity[]>();
  for (const entry of cities) {
    const group = groups.get(entry.state);
    if (group) group.push(entry);
    else groups.set(entry.state, [entry]);
  }
  return (
    <div className={styles.picker}>
      <label className={styles.field}>
        {copy(locale, 'शहर चुनें', 'Choose city')}
        <select value={city.key} onChange={(event) => setSelected(event.target.value)}>
          {[...groups]
            .sort(([a], [b]) => a.localeCompare(b, locale))
            .map(([state, entries]) => (
              <optgroup key={state} label={state}>
                {entries.map((entry) => (
                  <option key={entry.key} value={entry.key}>
                    {entry.city}
                  </option>
                ))}
              </optgroup>
            ))}
        </select>
      </label>
      <div className={styles.cityPanel} aria-live="polite">
        <div>
          <h2>{city.city}</h2>
          <p>{city.state}</p>
        </div>
        <AirQualityReading city={city} locale={locale} />
      </div>
      {city.stations.length > 0 && (
        <section className={styles.stations} aria-labelledby="cpcb-stations">
          <h2 id="cpcb-stations">{copy(locale, 'निगरानी केंद्रों की रीडिंग', 'Monitoring station readings')}</h2>
          <p className={styles.scale}>
            {copy(locale, 'CPCB फ़ीड में इन संख्याओं की इकाइयाँ और औसत की अवधि नहीं दी गई हैं। इसलिए इनसे राष्ट्रीय AQI नहीं निकाला जा सकता।',
              'CPCB’s feed gives no units or averaging periods for these values. They cannot be used to calculate a National AQI.')}
          </p>
          {city.stations.map((station) => (
            <details className={styles.station} key={station.name}>
              <summary>
                <strong>{station.name}</strong>
                <ObservationTime observedAt={station.observedAt} stale={asOf - Date.parse(station.observedAt) >= 10800000} locale={locale} />
              </summary>
              <dl className={styles.pollutants}>
                {Object.entries(station.reportedAverages).sort(([a], [b]) => a.localeCompare(b)).map(([pollutant, value]) => (
                  <div key={pollutant}>
                    <dt>{pollutant === 'PB' ? 'Pb' : pollutant}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </section>
      )}
      <details className={styles.legend}>
        <summary>{copy(locale, 'भारत का राष्ट्रीय AQI पैमाना', 'India’s National AQI scale')}</summary>
        <ul>
          {aqiBands.map((band) => (
            <li key={band.range}>
              <span className={`${styles.range} ${band.color}`}>{band.range}</span>{' '}
              {copy(locale, band.label, band.english)}
            </li>
          ))}
        </ul>
        <p className={styles.scale}>
          {copy(locale, 'CPCB निगरानी केंद्र के लिए कम से कम तीन प्रदूषकों का उप-सूचकांक देखता है। इनमें PM₂.₅ या PM₁₀ ज़रूरी है।',
            'CPCB requires at least three valid pollutant sub-indices, including PM₂.₅ or PM₁₀, to publish a station AQI.')}{' '}
          <a className={styles.source} href="https://www.cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvSG93X0FRSV9DYWxjdWxhdGVkLnBkZg%3D%3D">
            {copy(locale, 'गणना की विधि', 'CPCB methodology')}
          </a>
        </p>
      </details>
    </div>
  );
}
