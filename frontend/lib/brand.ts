export const appIcons = {
  favicon: '/icons/the-morning-express-48.png',
  standard: '/icons/the-morning-express-192.png',
  large: '/icons/the-morning-express-512.png',
  maskable: '/icons/the-morning-express-maskable.png',
  apple: '/icons/the-morning-express-apple.png',
} as const;

export const legacyAppIcons = [
  '/icons/morning-express-192.png',
  '/icons/morning-express-hindi-192.png',
  '/icons/morning-express-512.png',
] as const;

export const legacyBrandImages = [
  '/brand/the-morning-express-logo.jpg',
  '/brand/the-morning-express-masthead.png',
] as const;

export const brand = {
  name: 'TheMorningExpress',
  displayName: 'The Morning Express',
  searchAlias: 'The Morning Expres',
  formerName: 'UP24 Network',
  logoPath: '/brand/the-morning-express.webp',
  emailLogoPath: '/brand/the-morning-express-hindi.png',
  defaultTagline: 'खबर हमारी यकीन आपका',
  themeColors: { light: '#faf9f6', dark: '#111923' },
} as const;

export function isBrandPlaceholder(src: string) {
  return (
    src === brand.logoPath || src === brand.emailLogoPath ||
    [...Object.values(appIcons), ...legacyBrandImages, ...legacyAppIcons].some((path) => path === src) ||
    src === '/brand/up24-logo.png' || src === '/brand/newsroom-banner.png'
  );
}
