'use client';
import { useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { NewsImage } from '@/components/news-image';
import { useConsent } from '@/lib/consent';
import { CookiePreferences } from '@/components/cookie-consent';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './youtube-story.module.css';

export function YouTubeStory({
  videoId,
  title,
  thumbnail,
  id,
  locale = 'hi',
  sizes = '(max-width: 1100px) 100vw, 1050px',
}: {
  videoId: string;
  title: string;
  thumbnail: string;
  id?: string;
  locale?: SiteLocale;
  sizes?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const reduced = useReducedMotion();
  const { choice } = useConsent();
  const transferFocus = useRef(false);
  function focusAfterAction(node: HTMLElement | null) {
    if (node && transferFocus.current) {
      transferFocus.current = false;
      node.focus({ preventScroll: true });
    }
  }
  function togglePlayback(next: boolean) {
    transferFocus.current = true;
    setPlaying(next);
  }

  return (
    <div className="inline-video" id={id}>
      {playing && !choice?.externalVideo ? (
        <div
          ref={focusAfterAction}
          tabIndex={-1}
          className={styles.consent}
          role="group"
          aria-label={copy(locale, 'YouTube वीडियो की अनुमति', 'YouTube playback permission')}
        >
          <p>
            {copy(locale, 'यह वीडियो चलाने के लिए YouTube की अनुमति दें।', 'Allow YouTube to play this video here.')}
          </p>
          <CookiePreferences>
            {copy(locale, 'वीडियो की अनुमति बदलें', 'Change video permission')}
          </CookiePreferences>
          <button type="button" className={styles.cancel} onClick={() => togglePlayback(false)}>
            {copy(locale, 'वापस जाएँ', 'Go back')}
          </button>
        </div>
      ) : playing && choice?.externalVideo ? (
        <iframe
          ref={focusAfterAction}
          className="youtube-player"
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1&rel=0`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <motion.button
          ref={focusAfterAction}
          type="button"
          className="video-trigger"
          aria-label={copy(locale, `वीडियो चलाएँ: ${title}`, `Play video: ${title}`)}
          onClick={() => togglePlayback(true)}
          whileHover={reduced ? undefined : { scale: 1.012 }}
        >
          <NewsImage src={thumbnail} sizes={sizes} />
          <span className="video-shade" />
          <span className="play-mark" aria-hidden="true">
            <Play size={22} fill="currentColor" />
          </span>
        </motion.button>
      )}
    </div>
  );
}
