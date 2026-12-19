import Link from 'next/link';
import { ArticleProse } from '@/components/article-prose';
import { ArticleGallery } from '@/components/article-gallery';
import { NewsImage } from '@/components/news-image';
import { EditorialVideoPreview } from '@/components/newsroom/editorial-video-preview';
import { textLanguage } from '@/lib/language';
import type { ManagedArticle } from '@/lib/newsroom/types';
export function ArticlePreview({
  row,
  basePath,
  canPublish = false,
}: {
  row: ManagedArticle;
  basePath: '/admin' | '/newsroom';
  canPublish?: boolean;
}) {
  return (
    <section>
      <header className="cms-section-heading">
        <div>
          <p className="eyebrow">PRIVATE EDITORIAL PREVIEW</p>
          <h2>Review the report</h2>
        </div>
        <Link className="text-link" href={`${basePath}/articles/${row.id}${canPublish ? '#article-publish-actions' : ''}`}>
          {canPublish ? 'Continue to publishing' : 'Back to editor'}
        </Link>
      </header>
      <p className="preview-status">
        Story version {row.editionNumber ?? 1} · {row.status.toLowerCase()} · This preview is
        visible only to authorized newsroom accounts.
      </p>
      <article className="standalone-preview">
        <p className="eyebrow">{row.article.category}</p>
        <h2 className="preview-headline" lang={textLanguage(row.article.title)}>
          {row.article.title}
        </h2>
        <p className="article-deck" lang={textLanguage(row.article.summary)}>
          {row.article.summary}
        </p>
        <EditorialVideoPreview
          title={row.article.title}
          image={row.article.image}
          direct={row.article.videoUrl}
          youtube={row.article.youtubeId}
          reel={row.article.reelUrl}
          fallback={
            <div className="preview-image">
              <NewsImage
                src={row.article.image}
                alt={row.article.imageAlt}
                sizes="(max-width: 950px) 100vw, 850px"
              />
            </div>
          }
        />
        <div className="article-body">
          <ArticleProse paragraphs={row.article.paragraphs} heading="h3" />
          <ArticleGallery items={row.article.gallery} credit={row.article.mediaCredit ?? undefined} />
        </div>
        {row.article.english && (
          <details className="reporting-notes" lang="en">
            <summary>English translation</summary>
            <div className="article-body">
              <h3>{row.article.english.title}</h3>
              <p className="article-deck">{row.article.english.summary}</p>
              <ArticleProse paragraphs={row.article.english.paragraphs} heading="h4" />
            </div>
          </details>
        )}
      </article>
    </section>
  );
}
