import { SocialIcon } from '@/components/social-icon';
import { brand } from '@/lib/brand';
import { copy, type SiteLocale } from '@/lib/locale';
import type { PublicationChannel } from '@/lib/publication-channels';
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
  return (
    <a href={channel.url} target="_blank" rel="noopener noreferrer">
      <strong className={styles.label} lang="en">
        <SocialIcon name={channel.name} />
        {channel.name}
      </strong>
      {showPublisher && <span>{brand.displayName}</span>}
      <span className="sr-only">{copy(locale, ' (नए टैब में खुलेगा)', ' (opens in a new tab)')}</span>
    </a>
  );
}
