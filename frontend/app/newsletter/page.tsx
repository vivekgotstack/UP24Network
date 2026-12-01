import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import { NewsletterSection } from '@/components/newsletter-section';
import { SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';
import { copy } from '@/lib/locale';
import { getReaderLocale } from '@/lib/reader-locale';
import styles from '@/components/newsletter.module.css';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getReaderLocale();
  return {
    title: copy(locale, 'न्यूज़लेटर', 'Newsletter'),
    description: copy(
      locale,
      'द मॉर्निंग एक्सप्रेस की चुनिंदा खबरें सीधे अपने ईमेल पर पाएँ।',
      'Get selected stories by email from The Morning Express.',
    ),
    alternates: { canonical: '/newsletter' },
  };
}

export default async function NewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ confirmed?: string }>;
}) {
  const [locale, { confirmed }] = await Promise.all([getReaderLocale(), searchParams]);
  return (
    <>
      <SiteHeader compact />
      <main id="main-content" className={styles.page} lang={locale}>
        {confirmed === '1' ? (
          <section className={styles.confirmed}>
            <CircleCheck className={styles.statusIcon} size={28} aria-hidden="true" />
            <h1>{copy(locale, 'सदस्यता की पुष्टि हो गई', 'Subscription confirmed')}</h1>
            <p>
              {copy(
                locale,
                'द मॉर्निंग एक्सप्रेस का अगला न्यूज़लेटर आपके इनबॉक्स में आएगा।',
                'You’ll get the next edition of The Morning Express newsletter in your inbox.',
              )}
            </p>
            <Button asChild>
              <Link href="/latest">{copy(locale, 'ताज़ा खबरें पढ़ें', 'Read the latest news')}</Link>
            </Button>
          </section>
        ) : (
          <div className={styles.layout}>
            <header className={styles.heading}>
              <h1>{copy(locale, 'द मॉर्निंग एक्सप्रेस न्यूज़लेटर', 'The Morning Express Newsletter')}</h1>
              <p>
                {copy(
                  locale,
                  'लखनऊ, उत्तर प्रदेश और देश की चुनिंदा खबरें सीधे आपके इनबॉक्स में।',
                  'Selected reporting from Lucknow, Uttar Pradesh, and across India, delivered to your inbox.',
                )}
              </p>
            </header>
            <NewsletterSection variant="page" locale={locale} />
          </div>
        )}
      </main>
    </>
  );
}
