import { ReaderSkeleton } from '@/components/page-skeleton';
import { getReaderLocale } from '@/lib/reader-locale';

export default async function Loading() {
  return <ReaderSkeleton article locale={await getReaderLocale()} />;
}
