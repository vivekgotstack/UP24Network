import type { Metadata } from 'next';
import { ReaderContactForm } from '@/components/reader-contact-form';
import { SiteHeader } from '@/components/site-header';
import { copy } from '@/lib/locale';
import { getReaderLocale } from '@/lib/reader-locale';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getReaderLocale();
  return {
    title: copy(locale, 'खाता हटाने का अनुरोध', 'Request account deletion'),
    alternates: { canonical: '/delete-account' },
  };
}

export default async function DeleteAccountPage() {
  const locale = await getReaderLocale();
  return (
    <>
      <SiteHeader compact />
      <main id="main-content" className="publication-page" lang={locale}>
        <header className="publication-heading">
          <h1>{copy(locale, 'खाता हटाने का अनुरोध', 'Request account deletion')}</h1>
          <p className="publication-intro">
            {copy(
              locale,
              'वेबसाइट या Android ऐप के अपने TheMorningExpress खाते और उससे जुड़े डेटा को हटाने का अनुरोध करें।',
              'Request deletion of your TheMorningExpress website or Android app account and its associated data.',
            )}
          </p>
        </header>
        <div className="publication-copy">
          <section aria-labelledby="deletion-process">
            <h2 id="deletion-process">{copy(locale, 'अनुरोध कैसे पूरा होता है', 'How it works')}</h2>
            <p>
              {copy(
                locale,
                'नीचे अपना नाम और खाते में इस्तेमाल किया गया ईमेल पता दें। लॉगिन की ज़रूरत नहीं है। हमारी टीम खाते के ईमेल पर संपर्क करके पुष्टि करेगी और अनुरोध पूरा होने पर आपको बताएगी। अपना पासवर्ड या सत्यापन कोड किसी को न दें।',
                'Enter your name and the email address on your account. You can submit the form without signing in. Our team will contact that address to verify ownership and tell you when the request is complete. Keep your password and verification codes private.',
              )}
            </p>
          </section>
          <ReaderContactForm topic="ACCOUNT_DELETION" locale={locale} />
          <section aria-labelledby="deleted-account-data">
            <h2 id="deleted-account-data">{copy(locale, 'कौन-सा डेटा हटता है', 'Data we delete')}</h2>
            <p>
              {copy(
                locale,
                'अनुरोध पूरा होने पर हम सक्रिय डेटाबेस से आपका नाम, ईमेल, पासवर्ड हैश, खाता भूमिका, खाता सेटिंग्स, लॉगिन सत्र, रिफ़्रेश टोकन और पासवर्ड रीसेट व सत्यापन रिकॉर्ड हटाते हैं। इससे सभी उपकरणों पर आपका लॉगिन समाप्त हो जाता है।',
                'When we complete your request, we remove your name, email, password hash, account role, account settings, login sessions, refresh tokens, and stored password reset and verification records from the active database. This signs you out on every device.',
              )}
            </p>
          </section>
          <section aria-labelledby="retained-account-data">
            <h2 id="retained-account-data">
              {copy(locale, 'क्या रखा जाता है और कब तक', 'What we keep and for how long')}
            </h2>
            <ul>
              <li>
                {copy(
                  locale,
                  'अनुरोध का रिकॉर्ड और हमारा जवाब मामला बंद होने के बाद सामान्यतः 365 दिन तक रखे जाते हैं। कानूनी कारण से सुरक्षित रिकॉर्ड तब तक रखे जाते हैं, जब तक उनकी ज़रूरत है।',
                  'We normally keep the request record and our response for 365 days after the case closes. Records subject to a legal hold are kept until the hold ends.',
                )}
              </li>
              <li>
                {copy(
                  locale,
                  'प्रकाशित खबरें, बाइलाइन और उनसे जुड़े संपादकीय रिकॉर्ड प्रकाशन के संग्रह में रखे जा सकते हैं। इनके लिए खाते की समाप्ति से जुड़ी कोई निश्चित समय-सीमा नहीं है।',
                  'Published stories, bylines and supporting editorial records may remain in the publication archive indefinitely.',
                )}
              </li>
              <li>
                {copy(
                  locale,
                  'पुरानी बैकअप प्रतियों में खाता डेटा तब तक रह सकता है, जब तक उस बैकअप को हटाया नहीं जाता।',
                  'Older backup copies may contain account data until the backup is retired. The retention period depends on the backup.',
                )}
              </li>
              <li>
                {copy(
                  locale,
                  'सहेजी गई खबरें और पढ़ने की पसंद आपके उपकरण में तब तक रहती हैं, जब तक आप उन्हें या ऐप या ब्राउज़र का साइट डेटा साफ़ नहीं करते। न्यूज़लेटर के लिए हर ईमेल में दिए गए सदस्यता समाप्त करने के लिंक का इस्तेमाल करें।',
                  'Saved stories and reading preferences stay on your device until you remove them or clear its app or browser site data. If you subscribed to the separate newsletter, use the unsubscribe link in any issue to stop delivery.',
                )}
              </li>
            </ul>
          </section>
        </div>
      </main>
    </>
  );
}
