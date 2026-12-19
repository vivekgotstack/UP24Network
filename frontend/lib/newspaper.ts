export const NEWSPAPER_MAX_BYTES = 12 * 1024 * 1024;

export type NewspaperIssue = {
  id: string;
  publishedAt: string;
  expiresAt: string;
  pages: number;
};

export function editionDate(instant: string, locale: 'hi' | 'en', withTime = false) {
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: withTime ? 'short' : undefined,
  }).format(new Date(instant));
}
