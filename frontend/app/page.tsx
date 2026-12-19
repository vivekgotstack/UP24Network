import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { StoryCard } from '@/components/story-card';
import { BreakingNewsTicker } from '@/components/breaking-news-ticker';
import { getArticlePage, type Article } from '@/lib/articles';
import { localizeArticle } from '@/lib/article-locale';
import {
  homeLeadScope,
  newsSections,
  sectionHref,
  sectionCategories,
  sectionTitle,
} from '@/lib/sections';
import { cities, cityTitle } from '@/lib/regions';
import { RashifalCard } from '@/components/rashifal-section';
import { AirQualityStrip } from '@/components/air-quality-strip';
import { NewspaperCard } from '@/components/newspaper-card';
import { CricketScoreboard } from '@/components/cricket-scoreboard';
import { TrendingReels } from '@/components/trending-reels';
import { getPublicationSettings } from '@/lib/publication-api';
import { copy, type SiteLocale } from '@/lib/locale';
import { getReaderLocale } from '@/lib/reader-locale';
import { brand } from '@/lib/brand';
import { getPublicationChannels } from '@/lib/publication-channels';
import { PublicationChannelLink } from '@/components/publication-channel-link';
import { OfficialYouTubeFeed } from '@/components/official-youtube-feed';

export const dynamic = 'force-dynamic';
const origin = process.env.SITE_URL ?? 'http://127.0.0.1:3000';

function tickerHeadline(article: Article, locale: SiteLocale) {
  return {
    text: localizeArticle(article, locale).title,
    href: `/news/${encodeURIComponent(article.slug)}`,
  };
}

// The feed is already ordered by editorial priority. Reserve the first card,
// including when a separately posted copy has another address.
function homepageCards(locale: SiteLocale) {
  const seen = new Set<string>();
  const normalize = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return (article: Article) => {
    const { title, summary } = localizeArticle(article, locale);
    const keys = [`slug:${article.slug}`];
    if (article.id) keys.push(`id:${article.id}`);
    if (title.trim() && summary.trim()) keys.push(`copy:${normalize(title)}\n${normalize(summary)}`);
    if (keys.some((key) => seen.has(key))) return false;
    for (const key of keys) seen.add(key);
    return true;
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getReaderLocale();
  const title = `${brand.displayName} | ${copy(locale, 'उत्तर प्रदेश की ताज़ा खबरें', 'Uttar Pradesh News')}`;
  const description = copy(
    locale,
    `${brand.displayName} (पूर्व में ${brand.formerName}) पर पढ़ें लखनऊ, कानपुर, वाराणसी, प्रयागराज और पूरे उत्तर प्रदेश की ताज़ा खबरें।`,
    `${brand.displayName}, formerly ${brand.formerName}, covers breaking news and local stories from Lucknow, Kanpur, Varanasi, Prayagraj and across Uttar Pradesh.`,
  );
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/' },
    openGraph: {
      type: 'website',
      title,
      description,
      url: '/',
      siteName: brand.displayName,
      locale: locale === 'hi' ? 'hi_IN' : 'en_IN',
    },
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; view?: string }>;
}) {
  const filters = await searchParams;
  if (typeof filters.q === 'string' && filters.q.trim())
    redirect(`/search?q=${encodeURIComponent(filters.q)}`);
  if (typeof filters.category === 'string' && newsSections.some((s) => s.name === filters.category))
    redirect(sectionHref(filters.category));
  if (filters.view === 'latest') redirect('/latest');
  const settingsRequest = getPublicationSettings();
  const localeRequest = getReaderLocale();
  const tickerRequest = Promise.all([settingsRequest, localeRequest]).then(async ([settings, locale]) => {
    const legacy = settings.breakingTicker?.trim();
    const custom = (settings.breakingHeadlines ?? (legacy ? [legacy] : []))
      .map((text) => text.trim())
      .filter(Boolean);
    if (custom.length) return custom.map((text) => ({ text }));
    const limit = Math.min(5, Math.max(3, settings.breakingTickerLimit ?? 5));
    const breaking = await getArticlePage({ breakingOnly: true, size: limit }).catch(() => null);
    return breaking?.items.filter(homepageCards(locale)).map((article) => tickerHeadline(article, locale)) ?? [];
  });
  const [written, settings, locale, requestHeaders, headlines] = await Promise.all([
    getArticlePage({ writtenOnly: true, leadSection: homeLeadScope, size: 48 }),
    settingsRequest,
    localeRequest,
    headers(),
    tickerRequest,
  ]);
  const takeCard = homepageCards(locale);
  const cards = written.items.filter(takeCard);
  const [lead, ...remaining] = cards;
  const tickerItems = headlines.length ? headlines : lead ? [tickerHeadline(lead, locale)] : [];
  const briefCount = Math.min(3, Math.floor(remaining.length / 2));
  const recent = remaining.slice(0, briefCount);
  const published = remaining.slice(briefCount, briefCount + 6);
  const deskReports = remaining.slice(briefCount + published.length);
  const placed = new Map(
    cards
      .slice(0, 1 + briefCount + published.length)
      .map((article) => [article.slug, article]),
  );
  const showAirQuality = settings.showAirQuality !== false;
  const showCricket = settings.showCricketScores !== false;
  const now = new Date();
  const date = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    dateStyle: 'full',
    timeZone: 'Asia/Kolkata',
  }).format(now);
  const desks = [];
  for (const section of newsSections) {
    if (section.parent || ['uttar-pradesh', 'videos', 'rashifal'].includes(section.slug)) continue;
    const categories = sectionCategories(section);
    const reports = deskReports
      .filter(({ slug, category }) => !placed.has(slug) && categories.includes(category))
      .slice(0, 3);
    if (reports.length < 2) continue;
    desks.push({ ...section, categories, reports });
    for (const article of reports) placed.set(article.slug, article);
    if (desks.length === 4) break;
  }
  // A quieter section's next report can fall outside the homepage's shared feed.
  if (written.total > written.items.length) {
    await Promise.all(
      desks.map(async ({ categories, reports }) => {
        if (reports.length === 3) return;
        const shown = written.items.filter(({ category }) => categories.includes(category)).length;
        const page = await getArticlePage({
          categories, writtenOnly: true, size: Math.min(48, shown + 3),
        }).catch(() => null);
        const next = page?.items.find(
          (article) => categories.includes(article.category) && takeCard(article),
        );
        if (next) {
          reports.push(next);
          placed.set(next.slug, next);
        }
      }),
    );
  }
  const home = new URL('/', origin).href;
  const publisher = `${home}#publisher`;
  const channels = getPublicationChannels();
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${home}#website`,
        url: home,
        name: brand.displayName,
        alternateName: [brand.searchAlias, brand.name],
        publisher: { '@id': publisher },
      },
      {
        '@type': 'NewsMediaOrganization',
        '@id': publisher,
        url: home,
        name: brand.displayName,
        alternateName: [brand.searchAlias, brand.name, brand.formerName],
        logo: new URL(brand.logoPath, home).href,
        sameAs: channels.length ? channels.map(({ url }) => url) : undefined,
      },
    ],
  };
  return (
    <>
      <SiteHeader home />
      <main id="main-content" className="news-home">
        {tickerItems.length > 0 && (
          <BreakingNewsTicker headlines={tickerItems} locale={locale} />
        )}
        <header className="edition-heading" id="stories">
          <h1>{copy(locale, 'आज की प्रमुख खबरें', 'Today’s Top Stories')}</h1>
          <time
            dateTime={new Intl.DateTimeFormat('sv-SE', {
              dateStyle: 'short',
              timeZone: 'Asia/Kolkata',
            }).format(now)}
          >
            {date}
          </time>
        </header>
        <div className="edition-grid">
          {lead ? (
            <StoryCard article={lead} lead written />
          ) : (
            <section className="edition-empty">
              <h2>
                {copy(
                  locale,
                  'अभी कोई लिखित रिपोर्ट उपलब्ध नहीं है',
                  'Written reports will appear here as they’re published',
                )}
              </h2>
              <Link className="text-link" href="/latest">
                {copy(locale, 'ताज़ा खबरें देखें', 'Browse latest updates')}
              </Link>
            </section>
          )}
          {(recent.length > 0 || showAirQuality || settings.showNewspaper) && (
            <div className="edition-rail">
              {recent.length > 0 && (
                <section className="edition-recent" aria-labelledby="recent-articles">
                  <h2 id="recent-articles" className="edition-recent-heading">
                    {copy(locale, 'सुर्खियों में', 'Also in the headlines')}
                  </h2>
                  {recent.map((article) => (
                    <StoryCard
                      key={article.slug}
                      article={article}
                      compact
                      written
                      headingLevel={3}
                    />
                  ))}
                </section>
              )}
              {showAirQuality && (
                <Suspense fallback={null}>
                  <AirQualityStrip
                    locale={locale}
                    preferredCities={settings.homepageAirQualityCities ?? []}
                  />
                </Suspense>
              )}
              {settings.showNewspaper && <NewspaperCard locale={locale} />}
            </div>
          )}
        </div>
        <nav
          className="edition-cities"
          aria-label={copy(locale, 'उत्तर प्रदेश के शहर', 'Uttar Pradesh cities')}
        >
          <strong>{copy(locale, 'शहरों की खबरें', 'City news')}</strong>
          {cities.slice(0, 8).map((city) => (
            <Link key={city.slug} href={`/city/${city.slug}`}>
              {cityTitle(city, locale)}
            </Link>
          ))}
          <Link className="edition-all-cities" href="/region/uttar-pradesh">
            {copy(locale, 'उत्तर प्रदेश की सभी खबरें', 'All UP coverage')}{' '}
            <span aria-hidden="true">→</span>
          </Link>
        </nav>
        <div className="edition-secondary">
          {published.length > 0 && (
            <section className="edition-published" aria-labelledby="published-articles">
              <div className="section-heading">
                <h2 id="published-articles">
                  {copy(locale, 'नई प्रकाशित खबरें', 'Latest published reports')}
                </h2>
                <Link href="/latest">
                  {copy(locale, 'सभी खबरें', 'All reports')} <span aria-hidden="true">→</span>
                </Link>
              </div>
              <div className="story-grid">
                {published.map((article) => (
                  <StoryCard key={article.slug} article={article} written headingLevel={3} />
                ))}
              </div>
            </section>
          )}
          {(settings.showRashifal || showCricket || channels.length > 0) && (
            <div className="edition-utilities">
              {settings.showRashifal && (
                <Suspense fallback={null}>
                  <RashifalCard locale={locale} />
                </Suspense>
              )}
              {showCricket && <CricketScoreboard locale={locale} />}
              {channels.length > 0 && (
                <nav className="edition-widget edition-channels" aria-labelledby="official-channels">
                  <header className="edition-widget-heading">
                    <h2 id="official-channels">{copy(locale, 'आधिकारिक चैनल', 'Official channels')}</h2>
                  </header>
                  {channels.map((channel) => (
                    <PublicationChannelLink key={channel.name} channel={channel} locale={locale} />
                  ))}
                </nav>
              )}
            </div>
          )}
        </div>
        {desks.map((desk) => (
          <section className="more-stories" key={desk.slug}>
            <div className="section-heading">
              <h2>{sectionTitle(desk.name, locale)}</h2>
              <Link href={sectionHref(desk.name)}>{copy(locale, 'और पढ़ें', 'View section')}</Link>
            </div>
            <div className="story-grid">
              {desk.reports.map((article) => (
                <StoryCard key={article.slug} article={article} written headingLevel={3} />
              ))}
            </div>
          </section>
        ))}
        <Suspense fallback={null}>
          <TrendingReels />
        </Suspense>
        {settings.showVideo && (
          <Suspense fallback={null}>
            <OfficialYouTubeFeed
              locale={locale}
              publishedVideoIds={[...placed.values()].flatMap(({ youtubeId }) =>
                youtubeId ? [youtubeId] : [],
              )}
            />
          </Suspense>
        )}
      </main>
      <script
        type="application/ld+json"
        nonce={requestHeaders.get('x-nonce') ?? undefined}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
      />
    </>
  );
}
