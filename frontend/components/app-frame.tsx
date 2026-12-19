'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ReadingProgress } from '@/components/reading-progress';
import { CookieConsent, CookiePreferencesProvider } from '@/components/cookie-consent';
import type { SiteLocale } from '@/lib/locale';
import { ThemeSwitcher } from '@/components/theme-switcher';

export function AppFrame({
  children,
  footer,
  locale = 'hi',
}: {
  children: ReactNode;
  footer: ReactNode;
  locale?: SiteLocale;
}) {
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const historyTarget = useRef<string | null>(null);

  useLayoutEffect(() => {
    const onHistory = () => {
      historyTarget.current = window.location.pathname;
    };
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, []);

  useLayoutEffect(() => {
    // A new draft gets its permanent address in place while the author is typing.
    const assignedId = /^\/(admin|newsroom)\/articles\/[a-f0-9-]{36}$/i.test(pathname) &&
      previousPath.current === pathname.replace(/[^/]+$/, 'new');
    if (!assignedId && previousPath.current !== pathname && historyTarget.current !== pathname && !window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
    previousPath.current = pathname;
    historyTarget.current = null;
  }, [pathname]);

  const privateArea = /^\/(admin|newsroom)(\/|$)/.test(pathname);
  const frame = (
    <div className={privateArea ? 'workspace-frame' : 'site-shell'}>
      {!privateArea && <ReadingProgress />}
      {privateArea && (
        <div className="flex justify-end px-4 pt-2">
          <ThemeSwitcher locale={locale} />
        </div>
      )}
      {children}
      {!privateArea && footer}
      {!privateArea && <CookieConsent locale={locale} />}
    </div>
  );
  return privateArea ? (
    frame
  ) : (
    <CookiePreferencesProvider locale={locale}>{frame}</CookiePreferencesProvider>
  );
}
