'use client';

import Image from 'next/image';
import { useState, type ReactNode } from 'react';
import { Dialog } from 'radix-ui';
import { ChevronLeft, ChevronRight, LoaderCircle, Maximize2, Play, X } from 'lucide-react';
import { NewsImage } from '@/components/news-image';
import type { GalleryItem } from '@/lib/articles';
import { textLanguage } from '@/lib/language';
import { copy, type SiteLocale } from '@/lib/locale';
import styles from './article-gallery.module.css';

function isVideo(item: GalleryItem) {
  return item.url.endsWith('.mp4');
}

function GalleryMedia({
  item,
  locale,
  expanded = false,
  play = false,
}: {
  item: GalleryItem;
  locale: SiteLocale;
  expanded?: boolean;
  play?: boolean;
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const video = isVideo(item);
  const preview = video ? item.url.replace(/\.mp4$/, '.jpg') : item.url;
  const ready = () => setStatus('ready');
  const failed = () => setStatus('error');
  const unavailable = video
    ? copy(locale, 'वीडियो उपलब्ध नहीं है', 'Video unavailable')
    : copy(locale, 'तस्वीर उपलब्ध नहीं है', 'Photo unavailable');

  if (status === 'error') {
    // A missing poster should never prevent playback.
    if (video && !expanded) return null;
    return <span role="status">{unavailable}</span>;
  }
  return (
    <>
      {expanded && video ? (
        <video
          src={item.url}
          poster={preview}
          controls
          playsInline
          autoPlay={play}
          preload="metadata"
          aria-label={item.caption || copy(locale, 'वीडियो', 'Video')}
          onLoadedMetadata={ready}
          onError={failed}
        >
          {unavailable}
        </video>
      ) : (
        <Image
          src={preview}
          alt={item.caption || (expanded ? copy(locale, 'तस्वीर', 'Photo') : '')}
          fill
          className={styles.photo}
          unoptimized={preview.startsWith('/media/')}
          sizes={expanded ? '100vw' : '(max-width: 760px) 100vw, 760px'}
          loading={expanded ? 'eager' : 'lazy'}
          onLoad={ready}
          onError={failed}
        />
      )}
      {status === 'loading' && (expanded || !video) && (
        <span className={styles.loader} role="status">
          <LoaderCircle size={24} aria-hidden="true" />
          <span className="sr-only">{copy(locale, 'लोड हो रहा है', 'Loading')}</span>
        </span>
      )}
    </>
  );
}

type ViewerProps = {
  items: GalleryItem[];
  start: number;
  locale: SiteLocale;
  player?: ReactNode;
};

function Viewer({ items, start, locale, player }: ViewerProps) {
  const [{ index, play }, select] = useState({ index: start, play: true });
  const item = items[index];
  const multiple = items.length > 1;
  const label =
    player || isVideo(item) ? copy(locale, 'वीडियो', 'Video') : copy(locale, 'तस्वीर', 'Photo');

  // Only the Play button requests playback. Browsing to a video must stay quiet.
  function step(direction: number) {
    select({ index: (index + direction + items.length) % items.length, play: false });
  }

  return (
    <div
      className={styles.viewer}
      onKeyDown={(event) => {
        if (
          !multiple ||
          event.target instanceof HTMLVideoElement ||
          event.altKey ||
          event.metaKey ||
          event.ctrlKey
        )
          return;
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          step(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}
    >
      <div className={styles.toolbar}>
        <Dialog.Title aria-live="polite" aria-atomic="true">
          {label}{' '}
          {multiple && (
            <span>
              {index + 1} / {items.length}
            </span>
          )}
        </Dialog.Title>
        {multiple && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label={copy(locale, 'पिछला', 'Previous')}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label={copy(locale, 'अगला', 'Next')}>
              <ChevronRight aria-hidden="true" />
            </button>
          </>
        )}
        <Dialog.Close type="button" aria-label={copy(locale, 'बंद करें', 'Close')}>
          <X aria-hidden="true" />
        </Dialog.Close>
      </div>
      <div className={styles.stage}>
        {player ?? <GalleryMedia key={item.url} item={item} locale={locale} expanded play={play} />}
      </div>
      <Dialog.Description
        key={item.url}
        className={styles.caption}
        lang={textLanguage(item.caption)}
        aria-live="polite"
      >
        {item.caption}
      </Dialog.Description>
    </div>
  );
}

function MediaDialog(props: ViewerProps) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay} />
      <Dialog.Content className={styles.dialog} lang={props.locale}>
        <Viewer {...props} />
      </Dialog.Content>
    </Dialog.Portal>
  );
}

export function ArticleLead({
  image,
  alt,
  locale,
  children,
}: {
  image: string;
  alt: string;
  locale: SiteLocale;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const label = children
    ? copy(locale, 'वीडियो बड़ा करें', 'Enlarge video')
    : copy(locale, 'तस्वीर बड़ी करें', 'Enlarge photo');
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <div className="article-image">
        {!open && children}
        <Dialog.Trigger asChild>
          <button
            type="button"
            className={children ? styles.expandVideo : styles.leadPhoto}
            aria-label={`${label} — ${alt}`}
          >
            {children ? (
              <Maximize2 size={18} aria-hidden="true" />
            ) : (
              <>
                <NewsImage
                  src={image}
                  alt={alt}
                  priority
                  sizes="(max-width: 1100px) 100vw, 1050px"
                />
                <span className={styles.expand}>
                  <Maximize2 size={18} aria-hidden="true" />
                </span>
              </>
            )}
          </button>
        </Dialog.Trigger>
      </div>
      <MediaDialog
        locale={locale}
        start={0}
        items={[{ url: image, caption: alt }]}
        player={children}
      />
    </Dialog.Root>
  );
}

export function ArticleGallery({
  items,
  locale = 'en',
  credit,
}: {
  items?: GalleryItem[] | null;
  locale?: SiteLocale;
  credit?: string;
}) {
  if (!items?.length) return null;
  const videos = items.filter(isVideo).length;
  const heading =
    videos === items.length
      ? copy(locale, 'वीडियो', items.length === 1 ? 'Video' : 'Videos')
      : videos
        ? copy(locale, 'तस्वीरें और वीडियो', 'Photos and videos')
        : items.length === 1
          ? copy(locale, 'तस्वीर', 'Photo')
          : copy(locale, 'तस्वीरें', 'Photos');
  return (
    <section className={styles.gallery} lang={locale} aria-label={heading}>
      <h2>
        {heading}
        {items.length > 1 && <span>{items.length}</span>}
      </h2>
      <div className={styles.grid}>
        {items.map((item, index) => {
          const video = isVideo(item);
          const label = video
            ? copy(locale, 'वीडियो चलाएँ', 'Play video')
            : copy(locale, 'तस्वीर बड़ी करें', 'Enlarge photo');
          return (
            <figure key={item.url}>
              <Dialog.Root>
                <Dialog.Trigger asChild>
                  <button
                    type="button"
                    className={styles.preview}
                    aria-label={`${label} ${index + 1}${item.caption ? ` — ${item.caption}` : ''}`}
                  >
                    <GalleryMedia item={item} locale={locale} />
                    {video ? (
                      <span className={styles.play}>
                        <Play size={21} fill="currentColor" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className={styles.expand}>
                        <Maximize2 size={17} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                </Dialog.Trigger>
                <MediaDialog items={items} start={index} locale={locale} />
              </Dialog.Root>
              {item.caption && (
                <figcaption lang={textLanguage(item.caption)}>{item.caption}</figcaption>
              )}
            </figure>
          );
        })}
      </div>
      {credit && (
        <div className={styles.credit}>
          {copy(locale, 'मीडिया श्रेय', 'Media credit')} ·{' '}
          <span lang={textLanguage(credit)}>{credit}</span>
        </div>
      )}
    </section>
  );
}
