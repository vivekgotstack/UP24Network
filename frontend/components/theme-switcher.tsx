'use client';

import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { copy, type SiteLocale } from '@/lib/locale';
import {
  parseThemePreference,
  systemColourScheme,
  themePreferenceEvent,
  themePreferenceKey,
} from '@/lib/theme';
import styles from './theme-switcher.module.css';

type ThemeMode = 'light' | 'dark';

function subscribe(notify: () => void) {
  const system = window.matchMedia(systemColourScheme);
  window.addEventListener(themePreferenceEvent, notify);
  window.addEventListener('storage', notify);
  system.addEventListener('change', notify);
  return () => {
    window.removeEventListener(themePreferenceEvent, notify);
    window.removeEventListener('storage', notify);
    system.removeEventListener('change', notify);
  };
}

function snapshot(): ThemeMode {
  const preference = parseThemePreference(document.documentElement.dataset.themePreference);
  if (preference !== 'system') return preference;
  return window.matchMedia(systemColourScheme).matches ? 'dark' : 'light';
}

const serverSnapshot = (): ThemeMode => 'light';

function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  root.dataset.themePreference = mode;
  root.dataset.theme = mode;
  try {
    localStorage.setItem(themePreferenceKey, mode);
  } catch {
    // The preference still applies in the current tab when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent(themePreferenceEvent, { detail: mode }));
}

function changeTheme(mode: ThemeMode, trigger: HTMLElement) {
  const root = document.documentElement;
  const update = () => applyTheme(mode);
  if (
    root.dataset.theme === mode ||
    typeof document.startViewTransition !== 'function' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    root.hasAttribute('data-theme-reveal')
  ) {
    update();
    return;
  }

  const bounds = trigger.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.style.setProperty('--theme-reveal-x', `${x}px`);
  root.style.setProperty('--theme-reveal-y', `${y}px`);
  root.style.setProperty('--theme-reveal-radius', `${radius}px`);
  root.setAttribute('data-theme-reveal', '');
  const transition = document.startViewTransition(update);
  const cleanup = () => root.removeAttribute('data-theme-reveal');
  void transition.finished.then(cleanup, cleanup);
}

export function ThemeSwitcher({ locale = 'hi' }: { locale?: SiteLocale }) {
  const mode = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const nextMode = mode === 'dark' ? 'light' : 'dark';
  const Icon = nextMode === 'light' ? Sun : Moon;
  const label =
    nextMode === 'light'
      ? copy(locale, 'लाइट मोड पर जाएँ', 'Switch to light mode')
      : copy(locale, 'डार्क मोड पर जाएँ', 'Switch to dark mode');
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={styles.trigger}
      aria-label={label}
      title={label}
      onClick={(event) => changeTheme(nextMode, event.currentTarget)}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}
