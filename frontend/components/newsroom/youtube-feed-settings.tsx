'use client';

import { useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { cms } from '@/lib/cms';

const path = 'admin/automations/youtube/feed';
type Override = { videoId: string; hidden: boolean; priority: number | null; title: string | null };
type Settings = { displayLimit: number; overrides: Override[]; version: number };
type Overview = { settings: Settings; uploads: { id: string; title: string }[] };

export function YouTubeFeedSettings({ lastRunAt, busy }: { lastRunAt: string | null; busy: boolean }) {
  const client = useQueryClient();
  const queryKey = ['newsroom-youtube-feed', lastRunAt] as const;
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => cms<Overview>(path, 'GET', undefined, { signal }),
    enabled: open,
    placeholderData: keepPreviousData,
  });
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Customize homepage videos</summary>
      {query.isLoading && <p role="status">Loading channel uploads…</p>}
      {query.error && <p role="alert">{query.error.message}</p>}
      {query.data && (
        <FeedForm
          overview={query.data}
          busy={busy || query.isPlaceholderData}
          onSaved={(saved) => client.setQueryData(queryKey, saved)}
          onReload={async () => { await query.refetch({ throwOnError: true }); }}
        />
      )}
    </details>
  );
}

function FeedForm({ overview, busy, onSaved, onReload }: {
  overview: Overview;
  busy: boolean;
  onSaved: (saved: Overview) => void;
  onReload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const settings = draft ?? overview.settings;
  const rows = new Map(overview.uploads.map(({ id, title }) => [id, title]));
  const overrides = new Map(settings.overrides.map((entry) => [entry.videoId, entry]));
  for (const id of overrides.keys()) if (!rows.has(id)) rows.set(id, id);
  const dirty = JSON.stringify(settings) !== JSON.stringify(overview.settings);

  function setOverride(videoId: string, patch: Partial<Omit<Override, 'videoId'>>) {
    const next = { videoId, hidden: false, priority: null, title: null, ...overrides.get(videoId), ...patch };
    setDraft({
      ...settings,
      overrides: [
        ...settings.overrides.filter((entry) => entry.videoId !== videoId),
        ...(next.hidden || next.priority !== null || next.title ? [next] : []),
      ],
    });
    setFeedback('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const response = await cms<Overview>(path, 'PUT', settings);
      onSaved(response);
      setDraft(null);
      setFeedback('Homepage video settings saved.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Settings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="cms-form" onSubmit={save}>
      <fieldset className="cms-form" disabled={busy || saving}>
        <label>
          Homepage video count
          <select
            value={settings.displayLimit}
            onChange={(event) => {
              setFeedback('');
              setDraft({ ...settings, displayLimit: Number(event.target.value) });
            }}
          >
            {Array.from({ length: 9 }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>{count}</option>
            ))}
          </select>
        </label>
        {rows.size === 0 && <p className="cms-muted">Refresh the channel to see recent uploads here.</p>}
        {rows.size > 0 && (
          <p className="cms-muted">Set a priority to pin an upload. Lower numbers appear first while the upload is in the channel feed.</p>
        )}
        {[...rows].map(([id, title]) => {
          const override = overrides.get(id);
          return (
            <details key={id}>
              <summary>{override?.title || title}{override?.hidden ? ' · Hidden' : ''}</summary>
              <label>
                Homepage headline
                <input
                  value={override?.title ?? ''}
                  placeholder={title}
                  maxLength={200}
                  onChange={(event) => setOverride(id, { title: event.target.value || null })}
                />
              </label>
              <label>
                Priority
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={override?.priority ?? ''}
                  onChange={(event) => setOverride(id, { priority: event.target.value ? Number(event.target.value) : null })}
                />
              </label>
              <label className="cms-toggle">
                <input
                  type="checkbox"
                  checked={override?.hidden ?? false}
                  onChange={(event) => setOverride(id, { hidden: event.target.checked })}
                />
                Hide from homepage
              </label>
            </details>
          );
        })}
        <Button type="submit" disabled={!dirty}>{saving ? 'Saving…' : 'Save video settings'}</Button>
      </fieldset>
      {feedback && <p role="status">{feedback}</p>}
      {error && (
        <div className="cms-row-actions">
          <p role="alert">{error}</p>
          <Button type="button" variant="outline" disabled={saving || busy} onClick={async () => {
            setSaving(true);
            try {
              await onReload();
              setDraft(null);
              setError('');
            } catch (failure) {
              setError(failure instanceof Error ? failure.message : 'Settings could not be reloaded.');
            } finally {
              setSaving(false);
            }
          }}>Reload saved settings</Button>
        </div>
      )}
    </form>
  );
}
