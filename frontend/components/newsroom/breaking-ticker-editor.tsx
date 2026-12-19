'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { cms, type Account } from '@/lib/cms';
import { useNewsroomResource } from '@/lib/session';

type TickerUpdate = { headlines: string[]; version: number };
type Ticker = TickerUpdate & { text: string };
const path = 'admin/publication/breaking-ticker';
const maxHeadlines = 3;

export function BreakingTickerEditor({ user }: { user: Account }) {
  const ticker = useNewsroomResource<Ticker>(user, path);
  const [draft, setDraft] = useState<TickerUpdate | null>(null);
  const [entry, setEntry] = useState('');
  const save = useMutation({
    mutationFn: (input: TickerUpdate) => cms<Ticker>(path, 'PUT', input),
    onSuccess: (updated) => {
      ticker.setData(updated);
      setDraft(null);
    },
  });
  const current = ticker.data;
  const headlines = draft?.headlines ?? current?.headlines ?? (current?.text ? [current.text] : []);
  const full = headlines.length >= maxHeadlines;
  const nextHeadline = entry.trim();
  const canAdd = !!nextHeadline && !full && !headlines.includes(nextHeadline);

  function changeHeadlines(next: string[]) {
    if (!current) return;
    save.reset();
    setDraft({ headlines: next, version: draft?.version ?? current.version });
  }

  async function reload() {
    const result = await ticker.refetch();
    if (result?.isSuccess) {
      setDraft(null);
      setEntry('');
      save.reset();
    }
  }

  return (
    <section className="cms-card" aria-labelledby="breaking-ticker-editor-title">
      <h3 id="breaking-ticker-editor-title">Breaking News ticker</h3>
      {current && (
        <form
          className="cms-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (canAdd && !save.isPending) {
              changeHeadlines([...headlines, nextHeadline]);
              setEntry('');
            }
          }}
        >
          <label>
            Add a headline
            <input
              value={entry}
              maxLength={240}
              aria-describedby="breaking-ticker-help"
              disabled={full || save.isPending}
              onChange={(event) => setEntry(event.target.value)}
            />
          </label>
          <p id="breaking-ticker-help" className="cms-muted">
            Add up to three custom headlines. Clear them to show the newest reports marked
            Breaking News, or the lead story when no tags are active.
            {user.role === 'ADMIN' && (
              <>
                {' '}
                <Link className="text-link" href="/admin/settings#breaking-news">
                  Adjust the headline limit and tag lifetime
                </Link>
              </>
            )}
          </p>
          <div className="cms-row-actions">
            <Button type="submit" variant="outline" disabled={!canAdd || save.isPending}>
              Add headline
            </Button>
          </div>
          {headlines.length > 0 && (
            <ol className="grid gap-2" aria-label="Custom ticker headlines">
              {headlines.map((headline, index) => (
                <li key={headline} className="flex items-center justify-between gap-3 border-t border-border py-2">
                  <span>{headline}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete headline ${index + 1}`}
                    disabled={save.isPending}
                    onClick={() => changeHeadlines(headlines.filter((_, item) => item !== index))}
                  >
                    Delete
                  </Button>
                </li>
              ))}
            </ol>
          )}
          <div className="cms-row-actions">
            <Button
              type="button"
              disabled={!draft || save.isPending || !!nextHeadline}
              onClick={() => draft && save.mutate(draft)}
            >
              {save.isPending ? 'Saving…' : 'Save ticker'}
            </Button>
          </div>
        </form>
      )}
      {ticker.isPending && <p role="status">Loading ticker…</p>}
      {(save.error || ticker.error) && (
        <div role="alert">
          <p>{(save.error ?? ticker.error)?.message}</p>
          <Button
            type="button"
            variant="outline"
            disabled={ticker.isFetching}
            onClick={() => void reload()}
          >
            Reload saved ticker
          </Button>
        </div>
      )}
      {save.isSuccess && <p role="status">Ticker updated.</p>}
    </section>
  );
}
