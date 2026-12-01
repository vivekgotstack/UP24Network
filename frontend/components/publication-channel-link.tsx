import { SocialIcon } from '@/components/social-icon';
import { brand } from '@/lib/brand';
import { copy, type SiteLocale } from '@/lib/locale';
import { getPublicationChannels, type PublicationChannel } from '@/lib/publication-channels';
import styles from './publication-channel-link.module.css';

export function PublicationChannelLink({
  channel,
  locale,
  showPublisher = false,
}: {
  channel: PublicationChannel;
  locale: SiteLocale;
  showPublisher?: boolean;
}) {
  const isWhatsApp = channel.name === 'WhatsApp';
  return (
    <a
      href={channel.url}
      target="_blank"
      rel="noopener noreferrer"
      className={isWhatsApp ? styles.whatsapp : undefined}
    >
      <strong className={styles.label}>
        <SocialIcon name={channel.name} />
        {isWhatsApp ? copy(locale, 'WhatsApp पर फ़ॉलो करें', 'Follow on WhatsApp') : channel.name}
      </strong>
      {showPublisher && <span>{brand.displayName}</span>}
      <span className="sr-only">{copy(locale, ' (नए टैब में खुलेगा)', ' (opens in a new tab)')}</span>
    </a>
  );
}

export function WhatsAppFollowLink({ locale }: { locale: SiteLocale }) {
  const channel = getPublicationChannels().find(({ name }) => name === 'WhatsApp');
  return channel ? <PublicationChannelLink channel={channel} locale={locale} /> : null;
}
