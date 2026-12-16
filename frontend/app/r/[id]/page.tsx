import { notFound } from 'next/navigation';
import { cache } from 'react';
import ArticlePage, { generateMetadata as articleMetadata } from '@/app/news/[slug]/page';
import { articleIdFromCode } from '@/lib/article-sharing';
import { getPublishedArticleSlug } from '@/lib/articles';

export const dynamic = 'force-dynamic';
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
};

// Render the same article and metadata on the first response, including for link previews.
const articleParams = cache(async (code: string) => {
  const id = articleIdFromCode(code);
  if (!id) notFound();
  const slug = await getPublishedArticleSlug(id);
  if (!slug) notFound();
  return { slug };
});

export async function generateMetadata({ params }: Props) {
  return articleMetadata({ params: articleParams((await params).id) });
}

export default async function SharedArticle({ params, searchParams }: Props) {
  return <ArticlePage params={articleParams((await params).id)} searchParams={searchParams} />;
}
