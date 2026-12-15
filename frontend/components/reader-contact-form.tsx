'use client';

import Link from 'next/link';
import { useState, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cms, CmsError } from '@/lib/cms';
import { correspondenceTopics, type CorrespondenceTopic } from '@/lib/correspondence';
import { copy, type SiteLocale } from '@/lib/locale';

const hindiTopics: Record<CorrespondenceTopic, string> = {
  GENERAL: 'सामान्य प्रश्न',
  TIP: 'खबर की सूचना',
  CORRECTION: 'सुधार का अनुरोध',
  COMPLAINT: 'संपादकीय शिकायत',
  PRIVACY: 'गोपनीयता अनुरोध',
  ACCOUNT_DELETION: 'खाता हटाने का अनुरोध',
  ADVERTISING: 'विज्ञापन संबंधी प्रश्न',
};

type Receipt = { reference: string; receivedAt: string };

export function ReaderContactForm({
  topic,
  locale,
  reference,
}: {
  topic?: CorrespondenceTopic;
  locale: SiteLocale;
  reference?: { title: string; url: string };
}) {
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState('');
  const accountDeletion = topic === 'ACCOUNT_DELETION';
  const heading = topic
    ? copy(locale, hindiTopics[topic], correspondenceTopics[topic])
    : copy(locale, 'संदेश भेजें', 'Send us a message');
  const referenceText = reference
    ? `\n\n${copy(locale, 'संबंधित खबर', 'Related article')} · ${decodeURI(reference.url)}`
    : '';

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setSubmitting(true);
    setReceipt(null);
    setError('');
    try {
      const message = accountDeletion
        ? 'Please delete my TheMorningExpress account and associated data.'
        : String(fields.get('message') ?? '').trim();
      if (!message) {
        setError(copy(locale, 'कृपया संदेश लिखें।', 'Enter a message.'));
        return;
      }
      const acknowledgement = await cms<Receipt>('publication/contact', 'POST', {
        topic: topic ?? fields.get('topic'),
        name: String(fields.get('name') ?? '').trim(),
        email: String(fields.get('email') ?? '').trim(),
        subject: accountDeletion
          ? correspondenceTopics.ACCOUNT_DELETION
          : String(fields.get('subject') ?? '').trim(),
        message: message + referenceText,
      });
      form.reset();
      setReceipt(acknowledgement);
    } catch (reason) {
      setError(
        reason instanceof CmsError && reason.status === 429
          ? copy(locale, 'कृपया कुछ देर बाद दोबारा कोशिश करें।', 'Try again in a little while.')
          : reason instanceof CmsError && reason.status === 400
            ? copy(
                locale,
                'सभी ज़रूरी जानकारी और ईमेल पता जाँचें।',
                'Check that each field is complete and your email address is valid.',
              )
            : copy(
                locale,
                'संदेश नहीं भेजा जा सका। दोबारा कोशिश करें।',
                'Your message could not be sent. Please try again.',
              ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      id={accountDeletion ? 'request-deletion' : 'reader-contact'}
      aria-labelledby="reader-contact-title"
    >
      <h2 id="reader-contact-title">{heading}</h2>
      {reference && (
        <p>
          {copy(locale, 'संबंधित खबर', 'Related article')} ·{' '}
          <Link href={`${reference.url}?lang=${locale}`}>{reference.title}</Link>
        </p>
      )}
      <form className="reader-contact-form" onSubmit={submit} aria-busy={submitting}>
        <fieldset disabled={submitting}>
          {!topic && (
            <label>
              {copy(locale, 'विषय का प्रकार', 'Topic')}
              <select name="topic" defaultValue="GENERAL">
                {Object.entries(correspondenceTopics)
                  .filter(([value]) => value !== 'ACCOUNT_DELETION')
                  .map(([value, label]) => (
                    <option key={value} value={value}>
                      {copy(locale, hindiTopics[value as CorrespondenceTopic], label)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="reader-contact-fields">
            <label>
              {copy(locale, 'नाम', 'Name')}
              <input name="name" autoComplete="name" maxLength={100} required />
            </label>
            <label>
              {accountDeletion
                ? copy(locale, 'खाते का ईमेल पता', 'Account email address')
                : copy(locale, 'जवाब के लिए ईमेल', 'Reply email')}
              <input name="email" type="email" autoComplete="email" maxLength={254} required />
            </label>
          </div>
          {!accountDeletion && (
            <>
              <label>
                {copy(locale, 'शीर्षक', 'Subject')}
                <input name="subject" maxLength={160} required />
              </label>
              <label>
                {copy(locale, 'संदेश', 'Message')}
                <textarea
                  name="message"
                  rows={6}
                  maxLength={4000 - referenceText.length}
                  aria-describedby="contact-message-help"
                  required
                />
              </label>
              <p id="contact-message-help">
                {copy(
                  locale,
                  reference
                    ? 'बताएं कि खबर में क्या सुधार चाहिए। पासवर्ड और संवेदनशील दस्तावेज़ न भेजें।'
                    : 'किसी खबर से जुड़ा संदेश हो तो उसका लिंक दें। पासवर्ड और संवेदनशील दस्तावेज़ न भेजें।',
                  reference
                    ? 'Explain what needs correcting. Leave out passwords and sensitive documents.'
                    : 'Include the article URL if your message concerns a story. Leave out passwords and sensitive documents.',
                )}
              </p>
            </>
          )}
          <p>
            {copy(
              locale,
              'हम आपकी जानकारी का उपयोग समीक्षा और जवाब के लिए करते हैं।',
              'We use your details to review and respond.',
            )}{' '}
            <Link href="/privacy">{copy(locale, 'गोपनीयता नीति', 'Privacy policy')}</Link>
          </p>
          <Button type="submit" size="lg">
            {submitting
              ? copy(locale, 'भेज रहे हैं…', 'Sending…')
              : accountDeletion
                ? copy(locale, 'खाता हटाने का अनुरोध भेजें', 'Submit deletion request')
                : copy(locale, 'संदेश भेजें', 'Send message')}
          </Button>
        </fieldset>
        <div role="status">
          {receipt && (
            <>
              <p>
                {accountDeletion
                  ? copy(
                      locale,
                      'आपका अनुरोध मिल गया है। खाता हटाने से पहले हम आपके खाते के ईमेल पर संपर्क करेंगे।',
                      'We received your request. We’ll contact you at your account email before deleting anything.',
                    )
                  : copy(
                      locale,
                      'TheMorningExpress को आपका संदेश मिला। फ़ॉलो-अप के लिए संदर्भ संख्या सहेज लें।',
                      'TheMorningExpress received your message. Keep this reference for any follow-up.',
                    )}
              </p>
              <p>
                {copy(locale, 'संदर्भ संख्या', 'Reference number')} ·{' '}
                <code className="receipt-reference" dir="ltr">
                  {receipt.reference}
                </code>
              </p>
            </>
          )}
        </div>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
