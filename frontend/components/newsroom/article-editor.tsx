'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ArticleConflict } from '@/components/newsroom/article-conflict';
import { DeviceDrafts } from '@/components/newsroom/device-drafts';
import { emptyNotes, recoverDraft, useDeviceDraft } from '@/lib/newsroom/device-drafts';
import {
  EditorialCityPicker,
  EditorialSectionPicker,
} from '@/components/newsroom/editorial-picker';
import { ContinueStoryButton } from '@/components/newsroom/continue-story-button';
import { ArticleMediaFields } from '@/components/newsroom/article-media-fields';
import { GalleryFields, galleryLeadUrls } from '@/components/newsroom/gallery-fields';
import { ArticleGallery } from '@/components/article-gallery';
import { EditorialVideoPreview } from '@/components/newsroom/editorial-video-preview';
import {
  StaffReviewStatus,
  StaffEditorialSubmission,
} from '@/components/newsroom/staff-article-review';
import { cms, CmsError, type Account } from '@/lib/cms';
import { useNewsroomResource } from '@/lib/session';
import { openingSummary, reportTopics, reportWordCount } from '@/lib/newsroom/report-format';
import { defaultWorkflow, type WorkflowPolicy } from '@/lib/newsroom/workflows';
import { ArticleProse } from '@/components/article-prose';
import { NewsImage } from '@/components/news-image';
import { isBrandPlaceholder } from '@/lib/brand';
import { articleSharePath, whatsAppShareUrl } from '@/lib/article-sharing';
import { articleReviews, type ReviewHistory, type ReviewSubmission } from '@/lib/newsroom/reviews';
import { canonicalReelUrl, trendingReelsCategory } from '@/lib/instagram';
import type { PublicationPlacement } from '@/lib/newsroom/articles';
import styles from './article-admin.module.css';

import { cities, regions } from '@/lib/regions';
import { sections } from '@/lib/sections';
import {
  toDraft,
  slugify,
  videoId,
  allowedMedia,
  emptyEnglishDraft,
  type Draft,
  type ManagedArticle,
  type SaveArticle,
} from '@/lib/newsroom/types';

function CopyReportLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const [manualUrl, setManualUrl] = useState('');
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyLink() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setManualUrl('');
      setCopied(true);
    } catch {
      setCopied(false);
      setManualUrl(url);
    }
  }

  return (
    <>
      <Button
        type="button"
        className="bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700"
        onClick={copyLink}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite">{copied ? 'Copied!' : 'Copy link'}</span>
      </Button>
      {manualUrl && (
        <label className="w-full">
          Copy the published link manually
          <input readOnly value={manualUrl} onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}
    </>
  );
}

export function ArticleEditor({
  article,
  busy,
  onSave,
  onDirty,
  onCancel,
  user,
  recoveryId,
  onPublish,
  onEditorPublish,
}: {
  article: ManagedArticle | null;
  busy: boolean;
  onSave: (
    draft: SaveArticle,
    intent: 'save' | 'preview' | 'publish' | 'autosave',
  ) => Promise<ManagedArticle | undefined>;
  onPublish?: (saved: ManagedArticle) => Promise<ManagedArticle | undefined>;
  onEditorPublish?: (input: SaveArticle, placement?: PublicationPlacement) => Promise<ManagedArticle | undefined>;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  user: Account;
  recoveryId: string | null;
}) {
  const adminMode = user.role === 'ADMIN';
  const publishedPath = article?.status === 'PUBLISHED'
    ? articleSharePath(article.article.slug, article.id)
    : null;
  const editorPublication = Boolean(onEditorPublish);
  const workflow = useNewsroomResource<WorkflowPolicy>(user, 'auth/workflow', !adminMode);
  const history = useNewsroomResource<ReviewHistory>(
    user,
    articleReviews.staffPath(article?.id ?? ''),
    !adminMode && Boolean(article),
    { refetchInterval: 20_000 },
  );
  const latest = history.data?.reviews[0];
  const pendingReview = !adminMode && latest?.state === 'PENDING';
  const policy = workflow.data ?? defaultWorkflow;
  const [helpersEnabled, setHelpersEnabled] = useState(true),
    [assisting, setAssisting] = useState(false),
    [assistNotice, setAssistNotice] = useState('');
  const helpersAllowed = (adminMode || policy.autofill) && helpersEnabled;
  const requireDateline = !adminMode && policy.requireDateline;
  const requireSources = !adminMode && policy.requireSources;
  const requireMedia = !adminMode && policy.requireMedia;
  const requireContext = !adminMode && policy.requireEditorialContext;
  const requireTranslation = !adminMode && policy.requireEnglishTranslation;
  const requireTags = !adminMode && policy.requireTopicTags;
  const requireMediaCredit = !adminMode && policy.requireMediaCredit;
  const [recovered] = useState(() => recoverDraft(user.id, article?.id ?? null, recoveryId));
  const defaultsApplied = useRef(Boolean(article || recovered));
  const [draft, setDraft] = useState(() => recovered?.draft ?? toDraft(article));
  const [saved, setSaved] = useState(() => JSON.stringify(toDraft(article)));
  const [error, setError] = useState('');
  const [version, setVersion] = useState(recovered?.version ?? article?.version ?? null);
  const [articleStatus, setArticleStatus] = useState(article?.status);
  const [proposal, setProposal] = useState<SaveArticle | null>(null);
  const [placement, setPlacement] = useState<PublicationPlacement>({
    breaking: false, homeLead: false, sectionLead: false,
  });
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const [notes, setNotes] = useState(recovered?.notes ?? emptyNotes);
  const [conflict, setConflict] = useState(Boolean(recovered && article && recovered.version !== article.version));
  const [syncing, setSyncing] = useState(false);
  const [leadBusy, setLeadBusy] = useState(false);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const uploading = leadBusy || galleryBusy;
  const [syncError, setSyncError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const serialized = JSON.stringify(draft);
  const dirty = serialized !== saved;
  const unsaved = dirty || Boolean(notes.changeSummary || notes.verificationNotes);
  const device = useDeviceDraft(user.id, recovered, unsaved
    ? { articleId: article?.id ?? null, version, draft, notes } : null);
  const proposedUpdate = !adminMode && articleStatus === 'PUBLISHED';
  const reelArticle = draft.category === trendingReelsCategory;
  const canLead = !['Videos', trendingReelsCategory, 'Rashifal'].includes(draft.category);
  const topics = reportTopics(draft.topicLines);
  const wordCount = reportWordCount(draft.body);
  const minimumWords = reelArticle ? 12 : proposedUpdate ? 25 : 120;
  const canDeriveFields = adminMode || editorPublication || helpersAllowed;
  const articleSlug = draft.slug.trim() || (canDeriveFields && !proposedUpdate ? slugify(draft.title) : '');
  const approvedOnCurrentVersion =
    !editorPublication && latest?.state === 'APPROVED' && latest.articleVersion === version;
  const canReview =
    !adminMode && Boolean(workflow.data) &&
    (article ? Boolean(history.data) : editorPublication) &&
    !pendingReview &&
    !approvedOnCurrentVersion;
  useEffect(() => {
    if (defaultsApplied.current || !workflow.data) return;
    defaultsApplied.current = true;
    if (article) return;
    const next = {
      ...toDraft(),
      category: workflow.data.defaultCategory,
      city: workflow.data.defaultCity,
    };
    const known = cities.find((item) =>
      item.aliases.some((alias) => alias.toLowerCase() === next.city.trim().toLowerCase()),
    );
    next.region = known?.region ?? '';
    setDraft((current) => ({
      ...current,
      category: current.category || next.category,
      city: current.city || next.city,
      region: current.region || (current.city ? '' : next.region),
    }));
    setSaved(JSON.stringify(next));
  }, [workflow.data, article]);
  useEffect(() => {
    onDirty(unsaved || uploading);
  }, [unsaved, uploading, onDirty]);
  useEffect(() => {
    if (proposal && editorPublication) previewHeading.current?.focus();
  }, [proposal, editorPublication]);
  useEffect(() => {
    if (!unsaved && !uploading) return;
    const warn = (event: BeforeUnloadEvent) => {
      device.flush();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved, uploading, device.flush]);
  const set = (key: Exclude<keyof Draft, 'english' | 'gallery'>, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const setEnglish = (key: keyof Draft['english'], value: string) => {
    setDraft((current) => ({ ...current, english: { ...current.english, [key]: value } }));
  };
  function headline(value: string) {
    setDraft((current) => ({
      ...current,
      title: value,
      slug:
        helpersAllowed &&
        articleStatus !== 'PUBLISHED' &&
        (current.slug === slugify(current.title) || !current.slug)
          ? slugify(value)
          : current.slug,
    }));
  }
  function validated(forReview: boolean): SaveArticle {
    if (!draft.title.trim()) throw new Error('Add a headline.');
    if (!sections.includes(draft.category)) throw new Error('Choose a news section for this report.');
    const reelUrl = reelArticle ? canonicalReelUrl(draft.reelUrl) : null;
    if (reelArticle && !reelUrl)
      throw new Error(
        'Enter a public Instagram Reel link such as https://www.instagram.com/reel/ABC123/.',
      );
    if (!reelArticle && !draft.body.trim()) throw new Error('Add the report text.');
    if (forReview && requireDateline && !draft.city.trim())
      throw new Error('Add a location or dateline for this report.');
    const hasPhoto = !reelArticle && Boolean(draft.image && !draft.image.startsWith('/brand/'));
    const hasMedia = hasPhoto || draft.gallery.length > 0 || Boolean(reelUrl || draft.videoUrl.trim() || draft.youtubeId.trim());
    const leads = galleryLeadUrls(draft.image, draft.videoUrl);
    if (!reelArticle && draft.gallery.some(({ url }) => leads.has(url)))
      throw new Error('Remove the lead photo or video from the gallery so it appears only once.');
    if (forReview && requireMedia && !hasMedia)
      throw new Error('Choose a photograph or video for this report.');
    if (forReview && hasPhoto && !draft.imageAlt.trim())
      throw new Error('Add a description for the photograph.');
    if (!articleSlug || !/^[\p{L}\p{N}\p{M}_-]+$/u.test(articleSlug))
      throw new Error('Use letters, numbers and hyphens for the article slug.');
    const summary = draft.summary.trim() || (canDeriveFields ? openingSummary(draft.body) : '');
    if (!summary) throw new Error('Add an article summary.');
    if (topics.length > 8 || topics.some((tag) => tag.length > 60))
      throw new Error('Use up to eight topic tags of 60 characters each.');
    if (forReview) {
      if (requireContext && summary.length < 30)
        throw new Error('Write a summary of at least 30 characters.');
      if (requireContext && wordCount < minimumWords)
        throw new Error(`Write at least ${minimumWords} words in the report.`);
      if (requireTags && topics.length < 2) throw new Error('Add at least two distinct topic tags.');
      if (requireSources && draft.sourceNotes.trim().length < 25)
        throw new Error('Write at least 25 characters of source and verification notes.');
      if (requireMediaCredit && hasMedia && draft.mediaCredit.trim().length < 2) {
        throw new Error('Credit the creator or source of the report media.');
      }
    }
    if (!reelArticle && (!allowedMedia(draft.image) || !allowedMedia(draft.videoUrl, false)))
      throw new Error('Choose a local asset or an approved HTTPS media URL.');
    const { title, body } = draft.english;
    const englishSummary = draft.english.summary.trim() || (canDeriveFields ? openingSummary(body) : '');
    if (
      ((forReview && requireTranslation) || Object.values(draft.english).some((field) => field.trim())) &&
      (!title.trim() || !englishSummary.trim() || !body.trim())
    ) {
      throw new Error('Complete the English headline, summary, and report together.');
    }
    const { topicLines: _topicLines, ...fields } = draft;
    return {
      ...fields,
      ...(version === null ? { creationId: device.creationId } : {}),
      version,
      english: { ...draft.english, summary: englishSummary },
      slug: articleSlug,
      summary,
      tags: topics,
      mediaCredit: draft.mediaCredit.trim(),
      byline: adminMode ? draft.byline : '',
      reelUrl,
      image: reelArticle ? '' : draft.image,
      imageAlt: reelArticle ? '' : draft.imageAlt,
      youtubeId: reelArticle ? '' : videoId(draft.youtubeId.trim()),
      videoUrl: reelArticle ? '' : draft.videoUrl,
    };
  }
  const canSync = dirty && !busy && !syncing && !device.offline && !assisting &&
    !proposal && !conflict && !pendingReview && !approvedOnCurrentVersion && !confirmClose &&
    (!article || (articleStatus === 'DRAFT' && article.status === 'DRAFT')) &&
    (adminMode || Boolean(workflow.data && (!article || history.data))) &&
    draft !== recovered?.draft && !syncError;
  const syncDraft = useEffectEvent(async () => {
    if (!canSync) return;
    let input: SaveArticle;
    try {
      input = validated(false);
    } catch {
      // An incomplete form is still a valid device copy.
      return;
    }
    device.flush();
    setSyncing(true);
    try {
      const result = await onSave(input, 'autosave');
      if (!result) return;
      // Acknowledge only what was sent. New keystrokes must survive slow responses.
      setSaved(serialized);
      setVersion(result.version);
      setArticleStatus(result.status);
    } catch (reason) {
      if (reason instanceof CmsError && reason.problemType === 'urn:up24:article-version-conflict')
        setConflict(true);
      setSyncError(reason instanceof Error ? reason.message : 'Could not confirm the draft save.');
    } finally {
      setSyncing(false);
    }
  });
  useEffect(() => {
    if (!canSync) return;
    const timer = window.setTimeout(() => void syncDraft(), 8000);
    return () => window.clearTimeout(timer);
  }, [canSync, draft]);

  function acceptReport(result: ManagedArticle) {
    const next = toDraft(result);
    if (!notes.changeSummary && !notes.verificationNotes) device.clear();
    setDraft(next);
    setSaved(JSON.stringify(next));
    setVersion(result.version);
    setArticleStatus(result.status);
    setConflict(false);
    setSyncError('');
  }

  const submitBlocked = busy || syncing || uploading || conflict;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitBlocked) return;
    device.flush();
    setError('');
    try {
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      const intent = submitter instanceof HTMLButtonElement ? submitter.value : '';
      const forReview = intent === 'review' || proposedUpdate;
      if (!forReview && device.offline) return;
      const input = validated(forReview);
      if (forReview) {
        if (canReview && !conflict && (!proposedUpdate || dirty)) setProposal(input);
        return;
      }
      if (pendingReview || approvedOnCurrentVersion) return;
      const result = await onSave(input, intent === 'preview' || intent === 'publish' ? intent : 'save');
      if (result) {
        acceptReport(result);
        if (intent === 'publish' && onPublish) {
          const published = await onPublish(result);
          if (published) acceptReport(published);
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Check the article fields.');
      if (reason instanceof CmsError && reason.status >= 500) setSyncError(reason.message);
      setConflict(
        reason instanceof CmsError && reason.problemType === 'urn:up24:article-version-conflict',
      );
    }
  }
  function openReturned(input: SaveArticle) {
    const { version: _version, creationId: _creationId, tags, mediaCredit, ...returnedDraft } = input;
    setDraft((current) => ({
      ...returnedDraft,
      topicLines: tags ? tags.join('\n') : current.topicLines,
      mediaCredit: mediaCredit ?? current.mediaCredit,
      gallery: returnedDraft.gallery ?? current.gallery,
      reelUrl: returnedDraft.reelUrl ?? '',
      english: returnedDraft.english
        ? {
            title: returnedDraft.english.title ?? '',
            summary: returnedDraft.english.summary ?? '',
            body: returnedDraft.english.body ?? '',
            imageAlt: returnedDraft.english.imageAlt ?? '',
          }
        : current.english,
      byline: current.byline,
    }));
  }
  async function commitStaffArticle(request: ReviewSubmission) {
    if (!article) return;
    device.flush();
    const review = await articleReviews.submit(article.id, request);
    device.clear();
    setNotes(emptyNotes);
    setSyncError('');
    history.setData({ reviews: [review, ...(history.data?.reviews ?? [])], latestInput: null });
    setSaved(JSON.stringify(draft));
    setProposal(null);
    setConflict(false);
    void history.refetch();
  }
  async function publishPreview() {
    if (!proposal || !onEditorPublish || busy) return;
    device.flush();
    if (device.offline) {
      setError('You’re offline. Reconnect and select Publish when ready.');
      return;
    }
    setError('');
    try {
      const selectedPlacement = proposedUpdate ? undefined : {
        breaking: placement.breaking,
        homeLead: canLead && placement.homeLead,
        sectionLead: canLead && placement.sectionLead,
      };
      const published = await onEditorPublish(proposal, selectedPlacement);
      if (!published) return;
      acceptReport(published);
      setProposal(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The report could not be published.');
      if (reason instanceof CmsError && reason.status >= 500) setSyncError(reason.message);
      reviewConflict(reason);
    }
  }
  function reviewConflict(reason: unknown) {
    if (!(reason instanceof CmsError) || reason.status !== 409) return;
    void history.refetch();
    if (reason.problemType === 'urn:up24:article-version-conflict') {
      setConflict(true);
      setProposal(null);
    }
  }
  async function fetchVideoDetails() {
    setAssisting(true);
    setError('');
    setAssistNotice('');
    try {
      const id = videoId(draft.youtubeId.trim());
      if (!id) throw new Error('Enter a YouTube video link or ID first.');
      const details = await cms<{
        title: string;
        author: string;
        thumbnail: string;
        youtubeId: string;
        url: string;
      }>('admin/assist/video', 'POST', { videoId: id });
      setDraft((current) => {
        const title = current.title || details.title.slice(0, 500);
        const source = `Video source: ${details.url}${details.author ? ' · ' + details.author : ''}`;
        return {
          ...current,
          title,
          slug: current.slug || slugify(title),
          youtubeId: details.youtubeId,
          image: current.image || details.thumbnail,
          imageAlt:
            current.imageAlt ||
            (!current.image ? `Video thumbnail: ${details.title}`.slice(0, 500) : ''),
          sourceNotes: current.sourceNotes.includes(details.url)
            ? current.sourceNotes
            : [current.sourceNotes, source].filter(Boolean).join('\n').slice(0, 10000),
        };
      });
      setAssistNotice(
        'Video metadata added. Your existing headline and photograph were preserved. Review the source and write the report before publication.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Video details could not be fetched.');
    } finally {
      setAssisting(false);
    }
  }
  const saveLabel = pendingReview ? 'Submitted'
    : busy || syncing ? 'Saving to newsroom…'
    : unsaved ? device.status === 'stored' ? 'Saved on this device' : 'Unsaved changes'
    : article ? 'Saved to newsroom' : 'New draft';
  return (
    <section className="article-editor">
      <div className="cms-section-heading">
        <div>
          <p className="eyebrow">{article ? 'ARTICLE WORKSPACE' : 'NEW REPORT'}</p>
          <h2>
            {proposedUpdate
              ? editorPublication ? 'Edit published report' : 'Propose an update'
              : article
                ? 'Edit article'
                : adminMode
                  ? 'Write a report'
                  : 'Create a draft'}
          </h2>
          {article && <p className="field-help">Story version {article.editionNumber ?? 1}</p>}
          {publishedPath && (
            <div className="cms-row-actions">
              <a href={publishedPath} target="_blank" rel="noreferrer">Open report</a>
              <Button type="button" variant="outline" onClick={() => {
                const url = new URL(publishedPath, window.location.origin);
                window.open(whatsAppShareUrl(url.href), '_blank', 'noopener,noreferrer');
              }}>Share on WhatsApp</Button>
            </div>
          )}
        </div>
        <span className={`save-state ${unsaved ? 'is-dirty' : ''}`} role="status">
          {saveLabel}
        </span>
      </div>
      {!unsaved && !proposal && !pendingReview && !approvedOnCurrentVersion && (
        <DeviceDrafts owner={user.id} basePath={adminMode ? '/admin' : '/newsroom'} articleId={article?.id ?? null} />
      )}
      {unsaved && device.status === 'failed' && (
        <div className="cms-feedback is-error" role="alert">
          <p>Device storage is full or unavailable. Keep this tab open and save to the newsroom or copy your text.</p>
          <Button type="button" variant="outline" onClick={device.flush}>Retry</Button>
        </div>
      )}
      {device.offline ? (
        <p className="cms-feedback" role="status">You’re offline. Keep writing here. Reconnect to save or publish in the newsroom.</p>
      ) : syncError && unsaved && !conflict ? (
        <div className="cms-feedback is-error" role="alert">
          <p>{syncError} Check the article desk before retrying if the result is uncertain.</p>
          <a className="text-link" target="_blank" rel="noopener noreferrer" href={adminMode ? '/admin/articles' : '/newsroom/articles'}>Article desk</a>
        </div>
      ) : null}
      {recovered && draft === recovered.draft && unsaved && (
        <p className="field-help">Local copy restored. Review your changes before sending them to the newsroom.</p>
      )}
      {!adminMode && workflow.error && (
        <div className="cms-feedback is-error" role="alert">
          <p>Your workflow settings could not be loaded.</p>
          <Button type="button" variant="outline" onClick={() => void workflow.refetch()}>Retry</Button>
        </div>
      )}
      {!adminMode && article && (
        <>
          {history.error && (
            <div className="cms-feedback is-error" role="alert">
              <p>Review status is unavailable.</p>
              <Button type="button" variant="outline" onClick={() => void history.refetch()}>
                Retry
              </Button>
            </div>
          )}
          <StaffReviewStatus
            reviews={history.data?.reviews ?? []}
            latestInput={history.data?.latestInput}
            version={version}
            canResume={!unsaved && !submitBlocked && !proposal}
            onResume={openReturned}
          />
          {!editorPublication && (
            <StaffEditorialSubmission
              input={pendingReview ? null : proposal}
              published={proposedUpdate}
              onBack={() => setProposal(null)}
              onCommit={commitStaffArticle}
              onConflict={reviewConflict}
              notes={notes}
              onNotesChange={setNotes}
            />
          )}
        </>
      )}
      {editorPublication && proposal && (
        <section className="article-preview" aria-labelledby="editor-preview-title" aria-busy={busy}>
          <p className="eyebrow">Preview</p>
          <h2 id="editor-preview-title" ref={previewHeading} tabIndex={-1}>{proposal.title}</h2>
          <p className="article-deck">{proposal.summary}</p>
          <EditorialVideoPreview
            title={proposal.title}
            image={proposal.image}
            direct={proposal.videoUrl}
            youtube={proposal.youtubeId}
            reel={proposal.reelUrl}
            fallback={proposal.image && !isBrandPlaceholder(proposal.image) ? (
              <div className="preview-image">
                <NewsImage src={proposal.image} alt={proposal.imageAlt} sizes="(max-width: 850px) 100vw, 850px" />
              </div>
            ) : undefined}
          />
          <div className="article-body">
            <ArticleProse paragraphs={proposal.body.trim().split(/\n\s*\n/u)} heading="h3" />
            <ArticleGallery items={proposal.gallery} credit={proposal.mediaCredit} />
          </div>
          {!proposedUpdate && (
            <fieldset className="workflow-flags" disabled={busy}>
              <legend>Story placement</legend>
              {([
                ['breaking', 'Breaking news'],
                ...(canLead ? [['homeLead', 'Today’s main'], ['sectionLead', 'Section lead']] as const : []),
              ] as const).map(([key, label]) => (
                <label key={key}>
                  <input type="checkbox" checked={placement[key]} onChange={(event) => {
                    const checked = event.target.checked;
                    setPlacement((current) => ({ ...current, [key]: checked }));
                  }} />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          {error && <p className="inline-error" role="alert">{error}</p>}
          <p className="field-help">Publishing confirms that you checked the facts, media rights and editorial standards.</p>
          <div className="editor-actions">
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setProposal(null); setError(''); }}>
              Back to edit
            </Button>
            <Button type="button" disabled={busy} onClick={() => void publishPreview()}>
              {busy ? 'Publishing…' : proposedUpdate ? 'Publish corrections' : 'Publish'}
            </Button>
          </div>
        </section>
      )}
      {(pendingReview || approvedOnCurrentVersion) && (
        <Button type="button" variant="outline" onClick={onCancel}>
          Back to article desk
        </Button>
      )}
      <form
        className={`cms-form editor-form ${styles.editorForm}`}
        hidden={Boolean(proposal) || pendingReview || approvedOnCurrentVersion}
        onSubmit={submit}
        aria-busy={busy || assisting}
      >
        <fieldset className="editor-fields" disabled={busy || assisting}>
          <label>
            Headline
            <input
              name="title"
              required
              maxLength={500}
              value={draft.title}
              onChange={(event) => headline(event.target.value)}
              placeholder="खबर की स्पष्ट और सटीक हेडलाइन"
            />
          </label>
          <label>
            {reelArticle ? `Editorial context${requireContext ? '' : ' (optional)'}` : 'Report'}
            <textarea
              name="body"
              className="body-editor"
              required={!reelArticle}
              rows={adminMode ? 9 : 12}
              maxLength={100000}
              value={draft.body}
              onChange={(event) => set('body', event.target.value)}
              placeholder={
                reelArticle
                  ? 'Explain what the Reel shows and the context readers should know.'
                  : 'Open with the news. Leave a blank line between paragraphs.'
              }
            />
            <span className="field-help">
              {wordCount.toLocaleString('en-IN')} words
              {requireContext && ` · At least ${minimumWords} words required`}
              {!reelArticle && ' · For a subheading, start its own paragraph with ## and a space.'}
            </span>
          </label>
          <ArticleMediaFields
            draft={draft}
            reelArticle={reelArticle}
            adminMode={adminMode}
            busy={busy || assisting || galleryBusy}
            uploading={leadBusy}
            onBusyChange={setLeadBusy}
            assisting={assisting}
            helpersAllowed={helpersAllowed}
            requireMediaCredit={requireMediaCredit}
            set={set}
            onVideoDetails={() => void fetchVideoDetails()}
          />
          <GalleryFields
            items={draft.gallery}
            image={reelArticle ? '' : draft.image}
            videoUrl={reelArticle ? '' : draft.videoUrl}
            onChange={(gallery) => setDraft((current) => ({ ...current, gallery }))}
            onBusyChange={setGalleryBusy}
            disabled={busy || assisting || leadBusy}
          />
          <details
            className={styles.articleDetails}
            open={adminMode ? undefined : true}
            onInvalidCapture={(event) => {
              event.currentTarget.open = true;
            }}
          >
            <summary>
              {adminMode ? 'Article details & search' : 'Reporting details & search'}
            </summary>
            <div className={styles.articleDetailFields}>
              {!adminMode && policy.autofill && (
                <label className={styles.autofill}>
                  <input
                    type="checkbox"
                    checked={helpersEnabled}
                    onChange={(event) => setHelpersEnabled(event.target.checked)}
                  />
                  Use draft helpers
                </label>
              )}
              <label>
                Article address
                <input
                  name="slug"
                  required={!canDeriveFields || proposedUpdate}
                  readOnly={editorPublication && proposedUpdate}
                  maxLength={500}
                  value={draft.slug}
                  onChange={(event) => set('slug', event.target.value)}
                />
                <span className="field-help">/news/{articleSlug || 'article-slug'}</span>
                {helpersAllowed && articleStatus !== 'PUBLISHED' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => set('slug', slugify(draft.title))}
                  >
                    Use headline for address
                  </Button>
                )}
              </label>
              {adminMode && (
                <label>
                  Public byline
                  <input
                    name="byline"
                    maxLength={100}
                    value={draft.byline}
                    onChange={(event) => set('byline', event.target.value)}
                    placeholder="TheMorningExpress Editorial Team"
                  />
                  <span className="field-help">
                    Set the name readers see on this report. Leave blank to keep the current byline,
                    or use the publication default for a new report.
                  </span>
                </label>
              )}
              <div className="cms-form-row">
                <fieldset disabled={leadBusy} className="min-w-0">
                  <EditorialSectionPicker
                    value={draft.category}
                    choose={(value) => set('category', value)}
                  />
                </fieldset>
                <EditorialCityPicker
                  value={draft.city}
                  required={false}
                  custom={adminMode}
                  choose={(city, region) => {
                    setDraft((current) => ({ ...current, city, region: region ?? current.region }));
                  }}
                />
              </div>
              <label>
                Regional edition
                <select
                  name="region"
                  value={draft.region}
                  onChange={(event) => set('region', event.target.value)}
                >
                  <option value="">National / international / unassigned</option>
                  {regions.map((region) => (
                    <option key={region.slug} value={region.slug}>
                      {region.title}
                    </option>
                  ))}
                </select>
                <span className="cms-field-hint">
                  Select an edition even when reporting from a town outside the city directory.
                </span>
              </label>
              <label>
                {reelArticle ? 'Reel introduction' : 'Summary for readers and search'}
                <textarea
                  name="summary"
                  required={!canDeriveFields}
                  maxLength={2000}
                  rows={3}
                  value={draft.summary}
                  onChange={(event) => set('summary', event.target.value)}
                  placeholder={
                    reelArticle
                      ? 'Introduce the Reel, credit its creator, and explain why it matters.'
                      : canDeriveFields
                        ? 'Uses the opening paragraph when left blank.'
                        : undefined
                  }
                />
                <span className="field-help">
                  {canDeriveFields
                    ? 'Leave blank to use the opening paragraph.'
                    : 'Write a standalone summary of the main facts.'}
                  {requireContext && ' At least 30 characters required.'}
                </span>
                {helpersAllowed && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!draft.body.trim()}
                    onClick={() => set('summary', openingSummary(draft.body))}
                  >
                    Use opening paragraph as summary
                  </Button>
                )}
              </label>
              <label>
                Topic tags
                <textarea
                  name="topicLines"
                  rows={3}
                  maxLength={500}
                  value={draft.topicLines}
                  onChange={(event) => set('topicLines', event.target.value)}
                  placeholder={'लखनऊ\nमेट्रो विस्तार'}
                />
                <span className="field-help">
                  {topics.length}/8 added · One per line. Use specific people, places, or topics.
                  {requireTags && ' At least two required.'}
                </span>
              </label>
              <label>
                Private sources & verification{!requireSources && ' (optional)'}
                <textarea
                  name="sourceNotes"
                  rows={4}
                  maxLength={10000}
                  value={draft.sourceNotes}
                  onChange={(event) => set('sourceNotes', event.target.value)}
                  placeholder="Record the source, how the facts were checked, and any response received."
                />
                <span className="field-help">
                  Include source references, the facts they support, and any response you sought.
                  {requireSources && ' At least 25 characters required.'}
                </span>
              </label>
              <details className="reporting-notes" lang="en">
                <summary>English translation {requireTranslation ? '(required)' : '(optional)'}</summary>
                <p className="field-help">
                  Add a reviewed translation for the English edition.
                  {canDeriveFields ? ' A blank summary uses the opening of the English report.' : ' Include a headline, summary and full report.'}
                </p>
                <label>
                  English headline
                  <input
                    name="englishTitle"
                    maxLength={500}
                    value={draft.english.title}
                    onChange={(event) => setEnglish('title', event.target.value)}
                  />
                </label>
                <label>
                  English summary
                  <textarea
                    name="englishSummary"
                    rows={3}
                    maxLength={2000}
                    value={draft.english.summary}
                    onChange={(event) => setEnglish('summary', event.target.value)}
                  />
                </label>
                <label>
                  English report
                  <textarea
                    name="englishBody"
                    rows={10}
                    maxLength={100000}
                    value={draft.english.body}
                    onChange={(event) => setEnglish('body', event.target.value)}
                  />
                </label>
                <label>
                  English photograph description
                  <input
                    name="englishImageAlt"
                    maxLength={500}
                    value={draft.english.imageAlt}
                    onChange={(event) => setEnglish('imageAlt', event.target.value)}
                  />
                </label>
                {Object.values(draft.english).some(Boolean) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDraft((current) => ({ ...current, english: emptyEnglishDraft }));
                    }}
                  >
                    Clear English translation
                  </Button>
                )}
              </details>
            </div>
          </details>
          {device.offline && (
            <p className="field-help">Offline · {saveLabel}. Reconnect to send your changes.</p>
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          {assistNotice && (
            <p className="field-help" role="status">
              {assistNotice}
            </p>
          )}
          {uploading && <p role="status" className="field-help">Finish or cancel media uploads before previewing or publishing. You can keep writing.</p>}
          <div className="editor-actions" id="article-publish-actions">
            {!proposedUpdate && (
              <>
                <Button
                  disabled={submitBlocked}
                  type="submit"
                  variant={adminMode && articleStatus === 'PUBLISHED' ? 'default' : 'outline'}
                >
                  {busy || syncing ? 'Saving…' : articleStatus === 'PUBLISHED' ? 'Save changes' : 'Save draft'}
                </Button>
                {adminMode && onPublish && articleStatus !== 'PUBLISHED' && (
                  <Button type="submit" name="intent" value="publish" disabled={submitBlocked}>
                    Save and publish
                  </Button>
                )}
                {!editorPublication && (
                  <Button type="submit" name="intent" value="preview" variant="outline" disabled={submitBlocked}>
                    Save &amp; preview
                  </Button>
                )}
              </>
            )}
            {!adminMode && (article || editorPublication) && (
              <Button
                type="submit"
                name="intent"
                value="review"
                disabled={submitBlocked || !canReview || (proposedUpdate && !dirty)}
              >
                {editorPublication
                  ? 'Preview & publish'
                  : proposedUpdate
                    ? 'Review proposed update'
                    : 'Prepare review request'}
              </Button>
            )}
            {publishedPath && <CopyReportLink key={publishedPath} path={publishedPath} />}
            {article?.status === 'PUBLISHED' && (
              <ContinueStoryButton
                article={article}
                user={user}
                disabled={busy || uploading || unsaved}
              />
            )}
            <Button
              type="button"
              variant="ghost"
              disabled={busy || syncing || uploading}
              onClick={() => (unsaved ? setConfirmClose(true) : onCancel())}
            >
              Close editor
            </Button>
          </div>
          {adminMode && article?.status === 'PUBLISHED' && (
            <p className="field-help">
              Saving updates the live report. Use Continue story to draft the next version
              separately.
            </p>
          )}
          {proposedUpdate && (
            <p className="field-help">
              {editorPublication
                ? 'Readers see the current report until you publish the corrections.'
                : 'Readers see the current report until the administrator approves the update.'}
            </p>
          )}
          {!adminMode && !article && !editorPublication && (
            <p className="field-help">
              Save the draft to begin an editorial review request.
            </p>
          )}
        </fieldset>
      </form>
      {(conflict || approvedOnCurrentVersion) && article && (
        <ArticleConflict
          id={article.id}
          onReplace={(latest) => {
            device.clear();
            setNotes(emptyNotes);
            acceptReport(latest);
            setError('');
          }}
        />
      )}
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Close this report?"
        description="Keep a copy on this device and resume it from the article desk. This won’t publish the report."
        confirmLabel="Keep copy and close"
        cancelLabel="Keep editing"
        onConfirm={() => {
          if (!device.flush()) throw new Error('No device storage available. Keep editing or save to the newsroom first.');
          onDirty(false);
          onCancel();
        }}
      />
    </section>
  );
}
