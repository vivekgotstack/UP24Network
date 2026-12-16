import { notFound, redirect } from 'next/navigation';
import { articleIdPattern } from '@/lib/article-sharing';
import { getPublishedArticleSlug } from '@/lib/articles';

export default async function SharedArticle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!articleIdPattern.test(id)) notFound();
  const slug = await getPublishedArticleSlug(id);
  if (!slug) notFound();
  redirect(`/news/${encodeURIComponent(slug)}`);
}
