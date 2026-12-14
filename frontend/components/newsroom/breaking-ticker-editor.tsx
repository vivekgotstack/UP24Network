'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { cms, type Account } from '@/lib/cms';
import { useNewsroomResource } from '@/lib/session';

type Ticker = { text: string; version: number };
const path = 'admin/publication/breaking-ticker';

export function BreakingTickerEditor({ user }: { user: Account }) {
  const ticker = useNewsroomResource<Ticker>(user, path);
  const [draft, setDraft] = useState<Ticker | null>(null);
  const save = useMutation({
    mutationFn: (input: Ticker) => cms<Ticker>(path, 'PUT', input),
    onSuccess: (updated) => {
      ticker.setData(updated);
      setDraft(null);
    },
  });
  const value = draft ?? ticker.data;

  async function reload() {
    const result = await ticker.refetch();
    if (result?.isSuccess) {
      setDraft(null);
      save.reset();
    }
  }

  return (
    <section className="cms-card" aria-labelledby="breaking-ticker-editor-title">
      <h3 id="breaking-ticker-editor-title">Breaking News ticker</h3>
      {value && (
        <form
          className="cms-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft) save.mutate(draft);
          }}
        >
          <label>
            Ticker text
            <input
              value={value.text}
              maxLength={240}
              aria-describedby="breaking-ticker-help"
              disabled={save.isPending}
              onChange={(event) => {
                save.reset();
                setDraft({ ...value, text: event.target.value });
              }}
            />
          </label>
          <p id="breaking-ticker-help" className="cms-muted">
            Clear the text and save to use Today’s Top Stories headline automatically.
          </p>
          <div className="cms-row-actions">
            <Button type="submit" disabled={!draft || save.isPending}>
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
