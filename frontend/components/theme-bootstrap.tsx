import 'server-only';
import { brand } from '@/lib/brand';
import { themePreferenceEvent, themePreferenceKey } from '@/lib/theme';

// Run in the document head before the first paint. The existing per-request CSP nonce authorizes this script.
const initializeTheme = `(() => {
  const key = ${JSON.stringify(themePreferenceKey)};
  const eventName = ${JSON.stringify(themePreferenceEvent)};
  const root = document.documentElement;
  const chrome = document.querySelector('meta[name="theme-color"]');
  const colors = ${JSON.stringify(brand.themeColors)};
  const apply = (value) => {
    const mode = value === 'dark' ? 'dark' : 'light';
    root.dataset.theme = mode;
    chrome?.setAttribute('content', colors[mode]);
  };
  try { apply(localStorage.getItem(key)); } catch { apply('light'); }
  addEventListener('storage', (event) => {
    if (event.storageArea === localStorage && (event.key === key || event.key === null)) apply(event.newValue);
  });
  addEventListener(eventName, (event) => apply(event.detail));
})();`;

export function ThemeBootstrap({ nonce }: { nonce?: string }) {
  return (
    <>
      <meta name="color-scheme" content="light" />
      <meta name="theme-color" content={brand.themeColors.light} />
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: initializeTheme }} />
    </>
  );
}
