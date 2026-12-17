import type { Metadata, Viewport } from 'next';
import type { CSSProperties } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { connection } from 'next/server';
import { headers } from 'next/headers';
import './globals.css';
import { SiteFooter } from '@/components/site-footer';
import { AppFrame } from '@/components/app-frame';
import { Providers } from '@/components/providers';
import { ThemeBootstrap } from '@/components/theme-bootstrap';
import { getReaderLocale } from '@/lib/reader-locale';
import { appIcons, brand } from '@/lib/brand';
import { readerFeeds } from '@/lib/reader-feeds';

const indexable = process.env.SITE_INDEXABLE === 'true';
const logo = readFileSync(join(process.cwd(), 'public', brand.logoPath)).toString('base64');
const brandStyle = { '--brand-logo-image': `url("data:image/webp;base64,${logo}")` } as CSSProperties;
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? 'http://127.0.0.1:3000'),
  title: { default: `${brand.displayName} | खबर हमारी यकीन आपका`, template: `%s | ${brand.displayName}` },
  description: 'उत्तर प्रदेश, देश और दुनिया की खबरें, जमीनी रिपोर्ट और वीडियो।',
  applicationName: brand.name,
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: brand.name, statusBarStyle: 'default' },
  publisher: brand.displayName,
  alternates: {
    types: {
      'application/rss+xml': Object.values(readerFeeds).map(({ url, title }) => ({ url, title })),
    },
  },
  openGraph: { siteName: brand.displayName, locale: 'hi_IN', type: 'website' },
  icons: {
    icon: { url: appIcons.favicon, type: 'image/png', sizes: '48x48' },
    apple: { url: appIcons.apple, type: 'image/png', sizes: '180x180' },
  },
  robots: { index: indexable, follow: indexable },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const [locale, requestHeaders] = await Promise.all([getReaderLocale(), headers()]);
  return (
    <html lang={locale} data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <ThemeBootstrap nonce={requestHeaders.get('x-nonce') ?? undefined} />
      </head>
      <body id="top" style={brandStyle}>
        <Providers>
          <AppFrame locale={locale} footer={<SiteFooter />}>
            {children}
          </AppFrame>
        </Providers>
      </body>
    </html>
  );
}
