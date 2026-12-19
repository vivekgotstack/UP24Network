'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AdminWorkspace } from '@/components/newsroom/admin-workspace';
import { MediaUpload } from '@/components/newsroom/media-upload';
import { LoadingRows } from '@/components/page-skeleton';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useSession, useNewsroomResource } from '@/lib/session';
import { cms } from '@/lib/cms';
import type { AuthorProfile, PublicationSettings } from '@/lib/publication-api';
import styles from './publication-admin.module.css';

type AirQualityLocation = { key: string; name: string };

function SettingsForm({
  initial,
  onSaved,
  onReload,
  airQualityLocations,
}: {
  initial: PublicationSettings;
  onSaved: (settings: PublicationSettings) => void;
  onReload: () => Promise<unknown>;
  airQualityLocations: AirQualityLocation[];
}) {
  const [draft, setDraft] = useState<PublicationSettings>({
    breakingTickerLimit: 5,
    breakingExpiryHours: 24,
    ...initial,
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [reload, setReload] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const profiles = draft.authorProfiles ?? [];
  function updateProfile(index: number, patch: Partial<AuthorProfile>) {
    set('authorProfiles', profiles.map((profile, i) => i === index ? { ...profile, ...patch } : profile));
  }
  useEffect(() => {
    if (window.location.hash === '#breaking-news') {
      document.getElementById('breaking-news')?.scrollIntoView();
    }
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  function set<K extends keyof PublicationSettings>(key: K, value: PublicationSettings[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setDirty(true);
    setFeedback('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploading) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const {
        updatedAt: _updatedAt,
        breakingTicker: _breakingTicker,
        breakingHeadlines: _breakingHeadlines,
        ...input
      } = draft;
      const saved = await cms<PublicationSettings>('admin/publication/settings', 'PUT', {
        ...input,
        grievanceOfficerName: input.grievanceOfficerName?.trim() ?? '',
        grievanceEmail: input.grievanceEmail?.trim() ?? '',
      });
      setDraft(saved);
      setDirty(false);
      onSaved(saved);
      setFeedback('Publication settings saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Settings could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form className={styles.form} onSubmit={save} aria-busy={busy}>
        <div className={styles.actions}>
          <Button type="submit" disabled={busy || uploading || !dirty}>
            {busy ? 'Saving…' : 'Save settings'}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || uploading}
            onClick={() =>
              dirty
                ? setReload(true)
                : void onReload().catch((reason) =>
                    setError(
                      reason instanceof Error ? reason.message : 'Settings could not be reloaded.',
                    ),
                  )
            }
          >
            Reload
          </Button>
          <span>{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        </div>
        {error && (
          <p role="alert" className={`${styles.feedback} ${styles.error}`}>
            {error}
          </p>
        )}
        {feedback && (
          <p role="status" className={styles.feedback}>
            {feedback}
          </p>
        )}
        <fieldset className={styles.card} disabled={busy}>
          <h2>Publication identity</h2>
          <label>
            Hindi masthead tagline
            <input
              required
              maxLength={160}
              value={draft.tagline}
              onChange={(event) => set('tagline', event.target.value)}
            />
          </label>
          <label>
            Footer description
            <textarea
              maxLength={600}
              value={draft.footerDescription}
              onChange={(event) => set('footerDescription', event.target.value)}
            />
          </label>
          <p>The official TheMorningExpress logo stays the masthead mark.</p>
        </fieldset>
        <fieldset className={styles.card} disabled={busy || uploading}>
          <h2>Author profiles</h2>
          <p>Use the public byline printed on the article. The introduction and optional photo will appear on all reports with that byline.</p>
          {profiles.map((profile, index) => (
            <details key={index} className={styles.profile} open={!initial.authorProfiles?.[index]}>
              <summary>{profile.byline || 'New author'}</summary>
              <div className={styles.grid}>
                <div className={styles.profileFields}>
                  <label>
                    Public byline
                    <input required maxLength={100} value={profile.byline}
                      onChange={(event) => updateProfile(index, { byline: event.target.value })} />
                  </label>
                  <label>
                    Short introduction (up to 320 characters)
                    <textarea required maxLength={320} value={profile.bio}
                      onChange={(event) => updateProfile(index, { bio: event.target.value })} />
                  </label>
                </div>
                <div className={styles.profileFields}>
                  {profile.photo && (
                    <div className={styles.actions}>
                      <img src={profile.photo} width={64} height={64} alt="Author preview" />
                      <Button type="button" variant="outline" onClick={() => updateProfile(index, { photo: null })}>
                        Remove photo
                      </Button>
                    </div>
                  )}
                  <MediaUpload keepInLibrary onBusyChange={setUploading}
                    onUploaded={({ url }) => updateProfile(index, { photo: url })} />
                </div>
              </div>
              <Button type="button" variant="outline"
                onClick={() => set('authorProfiles', profiles.filter((_, i) => i !== index))}>
                Remove profile
              </Button>
            </details>
          ))}
          <div className={styles.actions}>
            <Button type="button" variant="outline" disabled={profiles.length >= 100}
              onClick={() => set('authorProfiles', [...profiles, { byline: '', bio: '' }])}>
              Add author
            </Button>
          </div>
        </fieldset>
        <fieldset className={styles.card} disabled={busy}>
          <h2>Public grievance contact</h2>
          <label>
            Grievance officer name
            <input
              maxLength={120}
              required={Boolean(draft.grievanceEmail)}
              value={draft.grievanceOfficerName ?? ''}
              onChange={(event) => set('grievanceOfficerName', event.target.value)}
            />
          </label>
          <label>
            Public grievance email
            <input
              type="email"
              maxLength={254}
              required={Boolean(draft.grievanceOfficerName)}
              value={draft.grievanceEmail ?? ''}
              onChange={(event) => set('grievanceEmail', event.target.value)}
            />
          </label>
          <p>These details appear on the public Complaints page. Use a monitored public mailbox.</p>
        </fieldset>
        <fieldset className={styles.card} disabled={busy}>
          <h2>Publication announcement</h2>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={draft.announcementEnabled}
              onChange={(event) => set('announcementEnabled', event.target.checked)}
            />
            <span>
              Display announcement<small>Show one short notice below the main navigation.</small>
            </span>
          </label>
          <label>
            Announcement text
            <textarea
              maxLength={400}
              required={draft.announcementEnabled}
              value={draft.announcement}
              onChange={(event) => set('announcement', event.target.value)}
            />
          </label>
        </fieldset>
        <fieldset className={styles.card} disabled={busy} id="breaking-news">
          <h2>Breaking news</h2>
          <div className={styles.grid}>
            <label>
              Maximum automatic headlines
              <select
                value={draft.breakingTickerLimit}
                onChange={(event) => set('breakingTickerLimit', Number(event.target.value))}
              >
                {[3, 4, 5].map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Remove breaking tags after (hours)
              <input
                type="number"
                required
                min={1}
                max={72}
                value={draft.breakingExpiryHours ?? ''}
                onChange={(event) =>
                  set('breakingExpiryHours', event.target.value ? event.target.valueAsNumber : undefined)
                }
              />
            </label>
          </div>
          <p>
            When the custom ticker is empty, the homepage shows the newest reports marked Breaking
            News. Tags expire 1–72 hours after marking, with a default of 24 hours. Shortening this
            period can remove existing tags. Custom headlines stay until an editor clears them.
          </p>
        </fieldset>
        <fieldset className={styles.card} disabled={busy}>
          <h2>Front-page sections</h2>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={draft.showAirQuality !== false}
              onChange={(event) => set('showAirQuality', event.target.checked)}
            />
            <span>
              Air quality (AirLive)
              <small>Show city air quality on the homepage. Manage refreshes in Automations.</small>
            </span>
          </label>
          {airQualityLocations.length > 0 && (
            <div className="cms-row-actions">
              {[0, 1].map((index) => {
                const selected = (draft.homepageAirQualityCities ?? []).filter((key) =>
                  airQualityLocations.some((city) => city.key === key),
                );
                return (
                  <label key={index}>
                    {index === 0 ? 'First air-quality city' : 'Second air-quality city'}
                    <select
                      value={selected[index] ?? ''}
                      disabled={!draft.showAirQuality}
                      onChange={(event) => {
                        const value = event.target.value;
                        const next = [selected[0] ?? '', selected[1] ?? ''];
                        next[index] = value;
                        set('homepageAirQualityCities', next.filter(Boolean));
                      }}
                    >
                      <option value="">{index === 0 ? 'Automatic when both slots are empty' : 'No second city'}</option>
                      {airQualityLocations.map((city) => (
                        <option key={city.key} value={city.key} disabled={selected[1 - index] === city.key}>
                          {city.name}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
          )}
          <label className={styles.toggle} id="daily-newspaper">
            <input
              type="checkbox"
              role="switch"
              checked={draft.showNewspaper === true}
              onChange={(event) => set('showNewspaper', event.target.checked)}
            />
            <span>
              Daily newspaper
              <small>
                Show the current edition below air quality. Editors and admins can upload it in
                Articles. Each edition expires after 24 hours.
              </small>
            </span>
          </label>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={draft.showCricketScores !== false}
              onChange={(event) => set('showCricketScores', event.target.checked)}
            />
            <span>
              Live cricket scores
              <small>Show the free, automatically updated tracker after reader consent.</small>
            </span>
          </label>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={draft.showVideo}
              onChange={(event) => set('showVideo', event.target.checked)}
            />
            <span>
              Video coverage
              <small>Show the homepage channel feed and the Videos navigation link.</small>
            </span>
          </label>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={draft.showRashifal}
              onChange={(event) => set('showRashifal', event.target.checked)}
            />
            <span>
              Daily Rashifal
              <small>
                Show the Rashifal card on the homepage and its secondary navigation link.
              </small>
            </span>
          </label>
          <p>These display settings do not change the separately controlled import schedules.</p>
        </fieldset>
        <div className={styles.actions}>
          <Button type="submit" disabled={busy || uploading || !dirty}>
            {busy ? 'Saving…' : 'Save settings'}
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={reload}
        onOpenChange={setReload}
        title="Reload saved settings?"
        description="Your unsaved changes will be discarded."
        confirmLabel="Discard and reload"
        destructive
        onConfirm={onReload}
      />
    </>
  );
}

export function PublicationSettingsPanel() {
  const session = useSession();
  const settings = useNewsroomResource<PublicationSettings>(
    session.data,
    'admin/publication/settings',
    session.data?.role === 'ADMIN',
  );
  const airQuality = useNewsroomResource<AirQualityLocation[]>(
    session.data,
    'admin/automations/aqi/locations',
    session.data?.role === 'ADMIN',
  );
  const [revision, setRevision] = useState(0);
  async function reload() {
    const result = await settings.refetch();
    if (result?.isError) throw result.error;
    setRevision((value) => value + 1);
  }
  return (
    <AdminWorkspace title="Publication settings" active="settings">
      <div className={styles.workspace}>
        <p className={styles.intro}>
          Control the publication identity, reader notices and front-page sections. Changes apply
          across the website after saving.
        </p>
        {settings.isLoading && <LoadingRows label="Loading publication settings…" />}
        {settings.error && (
          <p role="alert" className={`${styles.feedback} ${styles.error}`}>
            {settings.error.message}
          </p>
        )}
        {settings.data && (
          <SettingsForm
            key={revision}
            initial={settings.data}
            onSaved={settings.setData}
            onReload={reload}
            airQualityLocations={airQuality.data ?? []}
          />
        )}
      </div>
    </AdminWorkspace>
  );
}
