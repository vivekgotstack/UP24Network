import 'server-only';
import { cache } from 'react';

export type AirQualityStation = {
  name: string;
  observedAt: string;
  reportedAverages: Record<string, number>;
};

export type AirQualityCity = {
  key: string;
  state: string;
  city: string;
  featured: boolean;
  aqi: number | null;
  observedAt: string | null;
  stale: boolean;
  stations: AirQualityStation[];
};

export const getAirQuality = cache(async (): Promise<AirQualityCity[]> => {
  const backend = process.env.NEWS_API_URL ?? 'http://127.0.0.1:8080';
  try {
    const response = await fetch(`${backend}/api/air-quality`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) return await response.json();
  } catch {
    // The air quality feed is optional for the public reader.
  }
  return [];
});
