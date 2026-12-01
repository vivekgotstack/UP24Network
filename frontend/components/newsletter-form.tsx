'use client';

import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cms, CmsError } from '@/lib/cms';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './newsletter.module.css';

export function NewsletterForm({ locale }: { locale: SiteLocale }) {
  const hintId = useId();
  const inboxHeading = useRef<HTMLHeadingElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [address, setAddress] = useState('');
  const [error, setError] = useState<'email' | 'retry' | 'failed' | null>(null);

  useEffect(() => {
    if (address) inboxHeading.current?.focus();
  }, [address]);

  async function subscribe(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || address) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') ?? '').trim();
    if (!email || fields.get('consent') !== 'on') return;
    setSubmitting(true);
    setError(null);
    try {
      await cms<void>('publication/newsletter', 'POST', { email, consent: true });
      setAddress(email);
    } catch (failure) {
      const status = failure instanceof CmsError ? failure.status : 0;
      setError(status === 400 ? 'email' : status === 429 ? 'retry' : 'failed');
    } finally {
      setSubmitting(false);
    }
  }

  if (address)
    return (
      <div className={styles.inbox}>
        <MailCheck className={styles.statusIcon} size={28} aria-hidden="true" />
        <h2 ref={inboxHeading} tabIndex={-1}>
          {copy(locale, 'अपना ईमेल देखें', 'Check your inbox')}
        </h2>
        <p>
          {copy(
            locale,
            'सदस्यता पूरी करने के लिए अपने ईमेल में पुष्टिकरण लिंक खोलें।',
            'Open the confirmation link sent to your email.',
          )}{' '}
          <strong dir="ltr">{address}</strong>
        </p>
        <p>
          {copy(
            locale,
            'ईमेल नहीं दिख रहा? स्पैम फ़ोल्डर देखें। अगर आपने पहले पुष्टि कर दी है, तो आपकी सदस्यता सक्रिय है।',
            'Check Spam if the email is missing. If you’ve already confirmed this address, you’re all set.',
          )}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => setAddress('')}>
          {copy(locale, 'दूसरा ईमेल इस्तेमाल करें', 'Use a different email')}
        </Button>
      </div>
    );

  return (
    <>
      <h2 className={styles.formTitle}>{copy(locale, 'ईमेल से सदस्यता लें', 'Subscribe by email')}</h2>
      <form className={styles.form} onSubmit={subscribe} aria-busy={submitting}>
        <fieldset className={styles.fields} disabled={submitting}>
          <label className={styles.email}>
            {copy(locale, 'ईमेल पता', 'Email address')}
            <input
              type="email"
              name="email"
              autoComplete="email"
              spellCheck={false}
              maxLength={254}
              aria-invalid={error === 'email' || undefined}
              aria-describedby={hintId}
              required
            />
          </label>
          <label className={styles.consent}>
            <input name="consent" type="checkbox" required />
            <span>
              {copy(
                locale,
                'मैं द मॉर्निंग एक्सप्रेस का न्यूज़लेटर ईमेल से पाना चाहता/चाहती हूँ।',
                'I agree to receive The Morning Express newsletter by email.',
              )}
            </span>
          </label>
          <p id={hintId} className={styles.hint}>
            {copy(
              locale,
              'सदस्यता ईमेल की पुष्टि के बाद शुरू होती है। आप किसी भी अंक से सदस्यता रद्द कर सकते हैं।',
              'Confirm by email to subscribe. You can unsubscribe from any edition.',
            )}{' '}
            <Link href="/privacy">{copy(locale, 'गोपनीयता नीति', 'Privacy policy')}</Link>
          </p>
          <Button type="submit" size="lg" className={styles.submit}>
            {submitting
              ? copy(locale, 'अनुरोध भेज रहे हैं…', 'Sending…')
              : copy(locale, 'सदस्यता लें', 'Subscribe')}
          </Button>
        </fieldset>
      </form>
      {error && (
        <p className={styles.error} role="alert">
          {error === 'email'
            ? copy(locale, 'कृपया अपना ईमेल पता जाँचें।', 'Check your email address.')
            : error === 'retry'
              ? copy(locale, 'कृपया कुछ देर बाद दोबारा कोशिश करें।', 'Try again in a little while.')
              : copy(
                  locale,
                  'सदस्यता का अनुरोध पूरा नहीं हुआ। बाद में दोबारा कोशिश करें।',
                  'We could not submit your signup. Try again later.',
                )}
        </p>
      )}
    </>
  );
}
