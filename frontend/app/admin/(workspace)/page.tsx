import type { Metadata } from 'next';
import { NewsroomOverview } from '@/components/newsroom/overview';
export const metadata: Metadata = { title: 'Newsroom', robots: { index: false, follow: false } };
export default function AdminPage() {
  return <NewsroomOverview workspace="admin" />;
}
