import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { NewsImage } from '@/components/news-image';
import { Button } from '@/components/ui/button';
import type { GalleryItem } from '@/lib/articles';
import { MediaUpload } from './media-upload';
import { VideoUpload } from './video-upload';
import editor from './article-admin.module.css';
import styles from './gallery-fields.module.css';

const maxGalleryItems = 12;

// Lead fields also accept absolute addresses for uploaded media.
export function galleryLeadUrls(image: string, videoUrl: string) {
  return new Set(
    [image, videoUrl].map(
      (url) =>
        url
          .trim()
          .replace(/^https:\/\/(?:www\.)?(?:themorningexpres|up24network)\.com(?::\d+)?(?=\/)/, '')
          .split(/[?#]/, 1)[0],
    ),
  );
}

export function GalleryFields({
  items,
  onChange,
  onBusyChange,
  disabled,
  image,
  videoUrl,
}: {
  items: GalleryItem[];
  onChange: (items: GalleryItem[]) => void;
  onBusyChange: (busy: boolean) => void;
  disabled: boolean;
  image: string;
  videoUrl: string;
}) {
  const [opened, setOpened] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const leads = galleryLeadUrls(image, videoUrl);
  const remaining = maxGalleryItems - items.length;
  const uploadDisabled = disabled || uploading || remaining <= 0;

  function uploadState(busy: boolean) {
    setUploading(busy);
    onBusyChange(busy);
    if (busy) setNotice('');
  }

  function add(urls: string[]) {
    const used = new Set([...leads, ...items.map(({ url }) => url)]);
    const next = [...items];
    for (const url of urls) {
      if (used.has(url)) {
        setNotice('Skipped media already in the gallery or used as lead media.');
        continue;
      }
      if (next.length >= maxGalleryItems) break;
      used.add(url);
      next.push({ url, caption: '' });
    }
    if (next.length > items.length) onChange(next);
  }

  function move(index: number, to: number) {
    const next = [...items];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
  }

  return (
    <details
      className={editor.articleDetails}
      onToggle={(event) => {
        // Defer the video availability request until first use. Closing keeps uploads alive.
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary>
        Photo and video gallery (optional){' '}
        <span className={styles.count} aria-live="polite">
          {items.length} / {maxGalleryItems}
          {uploading && ' · Uploading…'}
        </span>
      </summary>
      {opened && (
        <div className={editor.articleDetailFields}>
          <p className="field-help">
            {remaining > 0
              ? 'Add photos and videos in the order readers should see them. Keep lead media separate.'
              : 'Gallery full. Remove an item to add another.'}
          </p>
          <div className={styles.uploads}>
            <MediaUpload
              maxFiles={remaining}
              disabled={uploadDisabled}
              onBusyChange={uploadState}
              onBatchUploaded={(photos) => add(photos.map(({ url }) => url))}
            />
            <VideoUpload
              label="Upload a gallery video"
              disabled={uploadDisabled}
              onBusyChange={uploadState}
              onReady={({ url }) => add([url])}
            />
          </div>
          {notice && (
            <p className="field-help" role="status">
              {notice}
            </p>
          )}
          {items.length > 0 && (
            <ol className={styles.list} aria-label="Gallery order">
              {items.map(({ url, caption }, index) => {
                const video = url.endsWith('.mp4');
                const label = (video ? 'Video ' : 'Photo ') + (index + 1);
                return (
                  <li key={url} className={styles.item}>
                    <div className={styles.thumbnail}>
                      <NewsImage
                        src={video ? url.replace(/\.mp4$/, '.jpg') : url}
                        alt={caption || label}
                        sizes="132px"
                      />
                    </div>
                    <div className={styles.controls}>
                      <label>
                        {label} caption (optional)
                        <input
                          value={caption}
                          disabled={disabled}
                          maxLength={500}
                          onChange={(event) => {
                            const next = [...items];
                            next[index] = { url, caption: event.target.value };
                            onChange(next);
                          }}
                        />
                      </label>
                      {leads.has(url) && (
                        <p className="inline-error" role="alert">
                          This is also the lead media. Remove it here or change the lead.
                        </p>
                      )}
                      <div className={styles.actions}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={'Move ' + label + ' up'}
                          disabled={disabled || index === 0}
                          onClick={() => move(index, index - 1)}
                        >
                          <ArrowUp aria-hidden="true" /> Up
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={'Move ' + label + ' down'}
                          disabled={disabled || index === items.length - 1}
                          onClick={() => move(index, index + 1)}
                        >
                          <ArrowDown aria-hidden="true" /> Down
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={'Remove ' + label + ' from gallery'}
                          disabled={disabled}
                          onClick={() => {
                            setNotice('');
                            onChange(items.filter((item) => item.url !== url));
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </details>
  );
}
