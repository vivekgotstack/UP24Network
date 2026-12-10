import { Suspense } from 'react';
import { AdminConsole } from '@/components/admin-console';
import { AirQualityStrip } from '@/components/air-quality-strip';
import { RashifalCard } from '@/components/rashifal-section';
import { getPublicationSettings } from '@/lib/publication-api';

async function DashboardAirQuality() {
  const { homepageAirQualityCities } = await getPublicationSettings();
  return (
    <AirQualityStrip
      locale="en"
      headingLevel={3}
      preferredCities={homepageAirQualityCities ?? []}
    />
  );
}

export function NewsroomOverview({ workspace }: { workspace: 'admin' | 'staff' }) {
  return (
    <AdminConsole
      workspace={workspace}
      airQuality={
        <Suspense fallback={null}>
          <DashboardAirQuality />
        </Suspense>
      }
      rashifal={
        <Suspense fallback={null}>
          <RashifalCard locale="en" headingLevel={3} />
        </Suspense>
      }
    />
  );
}
