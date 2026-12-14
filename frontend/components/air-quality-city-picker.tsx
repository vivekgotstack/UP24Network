'use client';

import { useState } from 'react';
import type { AirQualityCity } from '@/lib/air-quality-api';
import { AirQualityReading, aqiBands } from '@/components/air-quality-reading';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './air-quality.module.css';

export function AirQualityCityPicker({
  cities,
  initialCity,
  locale,
}: {
  cities: AirQualityCity[];
  initialCity: string;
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
      {city.method && (
        <dl className={styles.details}>
          {city.pm25 != null && (
            <div>
              <dt>PM₂.₅</dt>
              <dd>{city.pm25} µg/m³</dd>
            </div>
          )}
          <div>
            <dt>{copy(locale, 'रीडिंग का आधार', 'Reading basis')}</dt>
            <dd>
              {city.method === 'GROUND_STATIONS'
                ? copy(locale, 'ज़मीनी निगरानी केंद्र', 'Ground stations')
                : copy(locale, 'वायुमंडलीय मॉडल का अनुमान', 'Atmospheric model estimate')}
            </dd>
          </div>
        </dl>
      )}
      <details className={styles.legend}>
        <summary>{copy(locale, 'US AQI का पैमाना', 'US AQI scale')}</summary>
        <ul>
          {aqiBands.map((band) => (
            <li key={band.range}>
              <span className={`${styles.range} ${band.color}`}>{band.range}</span>{' '}
              {copy(locale, band.label, band.english)}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
