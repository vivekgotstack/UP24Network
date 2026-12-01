import 'server-only';

const defaultWhatsAppChannel = 'https://whatsapp.com/channel/0029VbE4b8tKrWR1UpWYVY0N';

const networks = [
  ['WhatsApp', 'WHATSAPP_CHANNEL_URL', ['whatsapp.com', 'www.whatsapp.com']],
  ['YouTube', 'YOUTUBE_CHANNEL_URL', ['youtube.com', 'www.youtube.com']],
  ['Facebook', 'FACEBOOK_PAGE_URL', ['facebook.com', 'www.facebook.com']],
  ['Instagram', 'INSTAGRAM_PROFILE_URL', ['instagram.com', 'www.instagram.com']],
  ['X (Twitter)', 'X_PROFILE_URL', ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com']],
] as const;

export type SocialName = (typeof networks)[number][0];
export type PublicationChannel = { name: SocialName; url: string };

export function getPublicationChannels(): PublicationChannel[] {
  return networks.flatMap(([name, key, hosts]) => {
    const value = (process.env[key] ?? (name === 'WhatsApp' ? defaultWhatsAppChannel : '')).trim();
    if (!value) return [];
    try {
      const url = new URL(value);
      if (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        url.pathname !== '/' &&
        hosts.some((host) => host === url.hostname) &&
        (name !== 'WhatsApp' || /^\/channel\/[A-Za-z0-9]+\/?$/.test(url.pathname))
      ) {
        return [{ name, url: url.href }];
      }
    } catch {
      // Ignore invalid profile configuration so the public pages still render.
    }
    return [];
  });
}
