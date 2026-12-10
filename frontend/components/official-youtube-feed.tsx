import { Play } from 'lucide-react';
import { NewsImage } from '@/components/news-image';
import { articleDate } from '@/lib/articles';
import { textLanguage } from '@/lib/language';
import { copy, type SiteLocale } from '@/lib/locale';

type Upload = { id: string; title: string; image: string; publishedAt: string };

async function latestUploads(publishedVideoIds: readonly string[]): Promise<Upload[]> {
  try {
    const backend = process.env.NEWS_API_URL ?? 'http://127.0.0.1:8080';
    const path = new URL('/api/youtube-feed', backend);
    if (publishedVideoIds.length) path.searchParams.set('exclude', publishedVideoIds.join(','));
    const response = await fetch(path, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2_500),
    });
    return response.ok ? await response.json() : [];
  } catch {
    return [];
  }
}

export async function OfficialYouTubeFeed({
  locale,
  publishedVideoIds,
}: {
  locale: SiteLocale;
  publishedVideoIds: readonly string[];
}) {
  const uploads = await latestUploads(publishedVideoIds);

  return (
    <section className="more-stories edition-videos" aria-labelledby="official-youtube-heading">
      <div className="section-heading">
        <h2 id="official-youtube-heading">
          {copy(locale, 'हमारे चैनल के नए वीडियो', 'Latest from our YouTube channel')}
        </h2>
        <a
          href="https://www.youtube.com/channel/UC5Gu1A0d70QSUThd_7VrPew"
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy(locale, 'हमारा चैनल', 'Visit channel')} <span aria-hidden="true">→</span>
        </a>
      </div>
      {uploads.length > 0 ? (
        <div className="story-grid">
          {uploads.map(({ id, title, image, publishedAt }) => (
            <article className="story-card" key={id}>
              <a
                href={`https://www.youtube.com/watch?v=${id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block"
              >
                <div className="story-image story-image-video">
                  <NewsImage
                    src={image}
                    alt=""
                    sizes="(max-width: 480px) 100vw, (max-width: 760px) 50vw, 33vw"
                  />
                  <span className="play-mark" aria-hidden="true">
                    <Play size={18} fill="currentColor" />
                  </span>
                </div>
                <div className="story-copy">
                  <h3 className="story-headline" lang={textLanguage(title)}>
                    {title}
                  </h3>
                  <div className="story-meta">
                    <time dateTime={publishedAt}>{articleDate(publishedAt, locale)}</time>
                    <span>YouTube</span>
                  </div>
                </div>
              </a>
            </article>
          ))}
        </div>
      ) : (
        <p className="edition-video-empty">
          {copy(
            locale,
            'फ़िलहाल यहाँ नए वीडियो उपलब्ध नहीं हैं।',
            'Recent uploads are currently unavailable here.',
          )}
        </p>
      )}
    </section>
  );
}
