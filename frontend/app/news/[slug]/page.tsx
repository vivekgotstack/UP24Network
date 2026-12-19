import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { articleDate, getArticle, getArticles, type Article } from '@/lib/articles';
import { StoryCard } from '@/components/story-card';
import { ArticleGallery, ArticleLead } from '@/components/article-gallery';
import { VideoStory } from '@/components/video-story';
import { YouTubeStory } from '@/components/youtube-story';
import { InstagramReel } from '@/components/instagram-reel';
import { ReadingExperience } from '@/components/reading-experience';
import { ArticleViewEvent } from '@/components/article-view-event';
import { ArticleProse } from '@/components/article-prose';
import { textLanguage } from '@/lib/language';
import { sectionHref, sectionTitle } from '@/lib/sections';
import { newest } from '@/lib/news';
import { copy, isSiteLocale } from '@/lib/locale';
import { getReaderLocale } from '@/lib/reader-locale';
import { getPublicationSettings } from '@/lib/publication-api';
import { localizeArticle } from '@/lib/article-locale';
import { canonicalReelUrl } from '@/lib/instagram';
import { brand, isBrandPlaceholder } from '@/lib/brand';
import { articleSharePath } from '@/lib/article-sharing';

export const dynamic = 'force-dynamic';
type Props = {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ lang?: string }>;
};
const deskBylines = new Set(['TheMorningExpress Editorial Team', 'TheMorningExpress Desk']);
const origin = process.env.SITE_URL ?? 'http://127.0.0.1:3000';

function AuthorPortrait({ name, photo }: { name: string; photo?: string | null }) {
  return (
    <span className="author-avatar" aria-hidden="true">
      {photo ? <img src={photo} width={52} height={52} alt="" /> : name.slice(0, 1)}
    </span>
  );
}

function articleCover({ image, youtubeId, videoUrl }: Article) {
  if (image && !isBrandPlaceholder(image)) return image;
  if (youtubeId && /^[\w-]{11}$/.test(youtubeId)) return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
  if (videoUrl?.startsWith('/media/videos/')) return videoUrl.replace(/\.mp4$/, '.jpg');
}

function decodeArticleSlug(segment: string): string | undefined {
  try {
    // Next can supply an encoded segment to the page and a decoded one to metadata.
    const slug = decodeURIComponent(segment);
    return /^[\p{L}\p{M}\p{N}_-]+$/u.test(slug) ? slug : undefined;
  } catch {
    return undefined;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = decodeArticleSlug((await params).slug);
  const [original, locale] = await Promise.all([
    slug ? getArticle(slug) : undefined,
    getReaderLocale(),
  ]);
  if (!original) return { title: copy(locale, 'खबर नहीं मिली', 'Report not found') };
  const article = localizeArticle(original, locale);
  const indexable = process.env.SITE_INDEXABLE === 'true' && !article.demo;
  const cover = articleCover(article);
  const preview = cover?.replace(/^(\/media\/[a-f0-9]{64})\.webp$/, '$1.jpg');
  const images = preview
    ? [{
        url: new URL(preview, origin),
        alt: cover === article.image && article.imageAlt ? article.imageAlt : article.title,
        type: preview.endsWith('.jpg') ? 'image/jpeg' : undefined,
      }]
    : [];
  const video = article.youtubeId
    ? { url: `https://www.youtube-nocookie.com/embed/${article.youtubeId}`, type: 'text/html' }
    : article.videoUrl
      ? { url: new URL(article.videoUrl, origin), type: 'video/mp4' }
      : undefined;
  return {
    title: article.title,
    description: article.summary,
    alternates: { canonical: `/news/${article.slug}` },
    robots: indexable
      ? { index: true, follow: true, 'max-image-preview': 'large' }
      : { index: false, follow: false },
    openGraph: {
      type: 'article',
      title: article.title,
      description: article.summary,
      url: `/news/${article.slug}`,
      siteName: brand.displayName,
      locale: textLanguage(article.title) === 'hi' ? 'hi_IN' : 'en_IN',
      images,
      videos: video ? [video] : undefined,
      publishedTime: article.publishedAt,
      authors: [article.author],
      section: article.category,
      tags: article.tags,
    },
    twitter: {
      card: preview ? 'summary_large_image' : 'summary',
      title: article.title,
      description: article.summary,
      images,
    },
  };
}
export default async function ArticlePage({ params, searchParams }: Props) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const slug = decodeArticleSlug((await params).slug);
  if (!slug) notFound();
  const [original, all, locale, settings] = await Promise.all([
    getArticle(slug),
    getArticles(),
    getReaderLocale(),
    getPublicationSettings(),
  ]);
  if (!original) notFound();
  const article = localizeArticle(original, locale);
  const requestedLocale = (await searchParams)?.lang;
  if (article.slug !== slug) {
    const languageQuery = isSiteLocale(requestedLocale) ? `?lang=${requestedLocale}` : '';
    permanentRedirect(`/news/${encodeURIComponent(article.slug)}${languageQuery}`);
  }
  const reelUrl = canonicalReelUrl(article.reelUrl);
  const byline = article.author.trim();
  const isDeskByline = deskBylines.has(byline);
  const authorKey = byline.toLowerCase();
  const profile = settings.authorProfiles?.find((item) => item.byline.toLowerCase() === authorKey);
  const otherReports = newest(all).filter((report) => report.slug !== slug);
  const authorReports = byline
    ? otherReports
        .filter((report) => report.author.trim().toLowerCase() === authorKey)
        .slice(0, 2)
        .map((report) => localizeArticle(report, locale))
    : [];
  const coverage = [...new Set([article, ...authorReports].map((report) => sectionTitle(report.category, locale)))];
  const topics = new Intl.ListFormat(locale, { type: 'conjunction' }).format(coverage);
  const intro = profile?.bio || copy(
    locale,
    `${brand.displayName} में ${byline} की हाल की रिपोर्टिंग में ${topics} से जुड़ी खबरें शामिल हैं।`,
    `${byline}’s recent reporting for ${brand.displayName} includes coverage of ${topics}.`,
  );
  const related = otherReports
    .filter((report) => !authorReports.some((authorReport) => authorReport.slug === report.slug))
    .sort(
      (a, b) => Number(b.category === article.category) - Number(a.category === article.category),
    )
    .slice(0, 3);
  const mediaCredit = article.mediaCredit?.trim();
  const cover = articleCover(article);
  const imageUrl = cover ? new URL(cover, origin).href : undefined;
  const hasMedia = Boolean(imageUrl || reelUrl || article.videoUrl || article.youtubeId);
  const tags = article.tags ?? [];
  const schema = {
    '@context': 'https://schema.org',
    '@type': article.category === 'Videos' || reelUrl ? 'Article' : 'NewsArticle',
    headline: article.title,
    inLanguage: textLanguage(article.title),
    description: article.summary,
    datePublished: article.publishedAt,
    image:
      imageUrl && mediaCredit && !reelUrl && !article.videoUrl && !article.youtubeId
        ? { '@type': 'ImageObject', url: imageUrl, creditText: mediaCredit }
        : imageUrl,
    articleSection: article.category,
    keywords: tags.length ? tags : undefined,
    mainEntityOfPage: new URL(`/news/${article.slug}`, origin).href,
    author: {
      '@type': isDeskByline ? 'Organization' : 'Person',
      name: byline,
      description: profile?.bio,
      image: profile?.photo ? new URL(profile.photo, origin).href : undefined,
    },
    publisher: {
      '@id': new URL('/#publisher', origin).href,
      '@type': 'NewsMediaOrganization',
      name: brand.displayName,
      logo: { '@type': 'ImageObject', url: new URL(brand.logoPath, origin).href },
    },
  };
  return (
    <>
      <SiteHeader category={article.category} compact />
      <main id="main-content" className="article-page">
        <nav className="breadcrumbs" aria-label={copy(locale, 'पृष्ठ का क्रम', 'Breadcrumb')}>
          <Link href="/">{copy(locale, 'मुख्य पृष्ठ', 'Home')}</Link>
          <span aria-hidden="true">/</span>
          <Link href={sectionHref(article.category)}>{sectionTitle(article.category, locale)}</Link>
        </nav>
        <article>
          {!article.demo && <ArticleViewEvent key={article.slug} slug={article.slug} />}
          <header className="article-heading">
            <p className="eyebrow">
              {sectionTitle(article.category, locale)}
              {article.city && (
                <>
                  {' '}
                  / <span lang={textLanguage(article.city)}>{article.city}</span>
                </>
              )}
            </p>
            <h1 lang={textLanguage(article.title)}>{article.title}</h1>
            <p className="article-deck" lang={textLanguage(article.summary)}>
              {article.summary}
            </p>
            <div className="article-byline">
              <AuthorPortrait name={byline} photo={profile?.photo} />
              <div>
                <strong lang={textLanguage(byline)}>
                  <Link href="#about-the-author">{byline}</Link>
                </strong>
                {article.updatedBy && (
                  <p>
                    {copy(locale, 'अपडेट', 'Updated by')}{' '}
                    <span lang={textLanguage(article.updatedBy)}>{article.updatedBy}</span>
                  </p>
                )}
                <p>
                  <time dateTime={article.publishedAt}>
                    {articleDate(article.publishedAt, locale)}
                  </time>
                  <span aria-hidden="true"> · </span>
                  {reelUrl
                    ? copy(locale, 'Instagram रील', 'Instagram Reel')
                    : article.youtubeId || article.videoUrl
                      ? copy(locale, 'वीडियो रिपोर्ट', 'Video report')
                      : copy(
                          locale,
                          `${article.readingMinutes} मिनट`,
                          `${article.readingMinutes} min read`,
                        )}
                </p>
                <p>
                  {copy(locale, 'संस्करण', 'Version')} {article.editionNumber ?? 1}
                  {article.continuationOfSlug && (
                    <>
                      {' '}
                      ·{' '}
                      <Link href={`/news/${encodeURIComponent(article.continuationOfSlug)}`}>
                        {copy(locale, 'पिछला संस्करण', 'Previous version')}
                      </Link>
                    </>
                  )}
                </p>
              </div>
            </div>
          </header>
          {hasMedia && <figure className="article-figure">
            {reelUrl ? (
              <InstagramReel url={reelUrl} title={article.title} locale={locale} />
            ) : (
              <ArticleLead
                image={article.image}
                alt={
                  article.youtubeId || article.videoUrl
                    ? article.title
                    : article.imageAlt || article.title
                }
                locale={locale}
              >
                {article.youtubeId ? (
                  <YouTubeStory
                    id="report-video"
                    videoId={article.youtubeId}
                    title={article.title}
                    thumbnail={cover ?? article.image}
                    locale={locale}
                  />
                ) : article.videoUrl ? (
                  <VideoStory
                    title={article.title}
                    poster={cover ?? article.image}
                    src={article.videoUrl}
                    large
                  />
                ) : null}
              </ArticleLead>
            )}
            {mediaCredit && (
              <figcaption>
                {copy(locale, 'मीडिया श्रेय', 'Media credit')} ·{' '}
                <span lang={textLanguage(mediaCredit)}>{mediaCredit}</span>
              </figcaption>
            )}
          </figure>}
          <ReadingExperience
            locale={locale}
            sharePath={articleSharePath(article.slug, article.id)}
            story={{
              slug: article.slug,
              title: article.title,
              category: article.category,
              publishedAt: article.publishedAt,
            }}
          >
            {article.demo && (
              <p className="sample-note">
                {copy(
                  locale,
                  'यह स्थानीय परीक्षण के लिए नमूना सामग्री है।',
                  'Sample content for local preview.',
                )}
              </p>
            )}
            <ArticleProse paragraphs={article.paragraphs} />
            {article.youtubeId && (
              <p className="article-source">
                <a
                  href={`https://www.youtube.com/watch?v=${article.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {copy(locale, 'YouTube पर देखें', 'Watch on YouTube')}
                </a>
              </p>
            )}
            <ArticleGallery
              items={article.gallery}
              locale={locale}
              credit={hasMedia ? undefined : mediaCredit}
            />
            {tags.length > 0 && (
              <ul
                className="article-topics"
                aria-label={copy(locale, 'खबर के विषय', 'Article topics')}
              >
                {tags.map((tag) => (
                  <li key={tag} lang={textLanguage(tag)}>
                    {tag}
                  </li>
                ))}
              </ul>
            )}
            <div className="article-end">
              <span aria-hidden="true" />
              <Link
                href={{
                  pathname: '/corrections',
                  query: { story: article.slug, lang: locale },
                  hash: 'reader-contact',
                }}
              >
                {copy(locale, 'सुधार का अनुरोध करें', 'Request a correction')}
              </Link>
              <Link href={sectionHref(article.category)}>
                {copy(locale, 'इस विभाग की खबरें', 'More in this section')}
              </Link>
            </div>
          </ReadingExperience>
          <section
            className="article-author"
            id="about-the-author"
            aria-labelledby="article-author-heading"
          >
            <div className="author-identity">
              <AuthorPortrait name={byline} photo={profile?.photo} />
              <div>
                <h2 id="article-author-heading">{copy(locale, 'लेखक के बारे में', 'About the author')}</h2>
                <h3 lang={textLanguage(byline)}>{byline}</h3>
              </div>
            </div>
            {isDeskByline && !profile ? (
              <p>
                {copy(
                  locale,
                  'TheMorningExpress का संपादकीय दल उत्तर प्रदेश, देश और दुनिया की खबरें प्रस्तुत करता है।',
                  'TheMorningExpress’s editorial desk covers Uttar Pradesh, national affairs, and international news.',
                )}{' '}
                <Link href="/editorial-policy">
                  {copy(locale, 'संपादकीय मानक', 'Editorial standards')}
                </Link>
              </p>
            ) : (
              <details className="author-intro">
                <summary>{copy(locale, 'लेखक का परिचय', 'More about the author')}</summary>
                <p lang={textLanguage(intro)}>{intro}</p>
              </details>
            )}
            {authorReports.length > 0 ? (
              <ul aria-label={copy(locale, 'लेखक की अन्य खबरें', 'More from this author')}>
                {authorReports.map((report) => (
                  <li key={report.slug}>
                    <Link
                      href={`/news/${encodeURIComponent(report.slug)}`}
                      lang={textLanguage(report.title)}
                    >
                      {report.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : !isDeskByline ? (
              <p>
                <Link href={sectionHref(article.category)}>
                  {sectionTitle(article.category, locale)}
                </Link>
              </p>
            ) : null}
          </section>
        </article>
        {related.length > 0 && (
          <section className="more-stories related-stories">
            <div className="section-heading">
              <h2>{copy(locale, 'यह भी पढ़िए', 'Related reports')}</h2>
            </div>
            <div className="story-grid">
              {related.map((report) => (
                <StoryCard key={report.slug} article={report} />
              ))}
            </div>
          </section>
        )}
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
        />
      </main>
    </>
  );
}
