'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cms, type Account } from '@/lib/cms';
import { editionDate, NEWSPAPER_MAX_BYTES, type NewspaperIssue } from '@/lib/newspaper';
import { useNewsroomResource } from '@/lib/session';

const path = 'admin/publication/newspaper';
type Status = { enabled: boolean; issue: NewspaperIssue | null };
type Change = { id: string; file?: File };

export function NewspaperEditor({ user }: { user: Account }) {
  const [expanded, setExpanded] = useState(false);
  const [confirmedChange, setConfirmedChange] = useState<Change | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const desk = useNewsroomResource<Status>(user, path, expanded);
  const issue = desk.data?.issue;
  const save = useMutation({
    mutationFn: ({ id, file }: Change) =>
      cms<Status>(`${path}/${id}`, file ? 'PUT' : 'DELETE', file),
    onSuccess: (status) => {
      desk.setData(status);
      if (input.current) input.current.value = '';
    },
    onError: () => void desk.refetch(),
  });

  return (
    <details className="cms-card" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Daily newspaper</summary>
      {desk.isLoading && <p role="status">Checking the current edition…</p>}
      {desk.error && (
        <p role="alert">
          {desk.error.message}{' '}
          <button className="text-link" type="button" onClick={() => void desk.refetch()}>Retry</button>
        </p>
      )}
      {desk.data && (
        <form
          className="cms-form mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            const file = input.current?.files?.[0];
            if (!file || save.isPending) return;
            if (issue) setConfirmedChange({ id: issue.id, file });
            else save.mutate({ id: 'new', file });
          }}
        >
          <p aria-live="polite">
            {issue
              ? `${issue.pages} pages · Published ${editionDate(issue.publishedAt, 'en', true)} IST · Expires ${editionDate(issue.expiresAt, 'en', true)} IST`
              : 'No current edition.'}
          </p>
          <p className="cms-muted">
            Homepage display is {desk.data.enabled ? 'on' : 'off'}.{' '}
            {user.role === 'ADMIN' ? (
              <Link className="text-link" href="/admin/settings#daily-newspaper">Change visibility</Link>
            ) : 'Only administrators can change visibility.'}
          </p>
          <label>
            Newspaper PDF
            <input
              ref={input}
              type="file"
              accept=".pdf,application/pdf"
              required
              disabled={save.isPending}
              aria-describedby="edition-help"
              onChange={({ currentTarget }) => {
                save.reset();
                const file = currentTarget.files?.[0];
                currentTarget.setCustomValidity(file && file.size > NEWSPAPER_MAX_BYTES
                  ? 'Choose a PDF up to 12 MiB.' : '');
                currentTarget.reportValidity();
              }}
            />
          </label>
          <p id="edition-help" className="cms-muted">
            Up to 12 MiB and 32 pages. The edition stays in memory for 24 hours or until a server
            restart. No archive is kept.
          </p>
          <div className="cms-row-actions">
            <Button type="submit" disabled={save.isPending}>
              {issue ? 'Replace edition' : 'Publish edition'}
            </Button>
            {issue && (
              <Button variant="outline" type="button" disabled={save.isPending}
                onClick={() => setConfirmedChange({ id: issue.id })}>
                Remove edition
              </Button>
            )}
          </div>
          {save.isPending && <p role="status">{save.variables.file ? 'Preparing pages…' : 'Removing edition…'}</p>}
          {save.isError && <p role="alert" className="inline-error">{save.error.message}</p>}
          {save.isSuccess && <p role="status">{save.data.issue ? 'Edition published.' : 'Edition removed.'}</p>}
        </form>
      )}
      <ConfirmDialog
        open={confirmedChange !== null}
        onOpenChange={(open) => { if (!open) setConfirmedChange(null); }}
        title={confirmedChange?.file ? 'Replace the current edition?' : 'Remove the current edition?'}
        description={confirmedChange?.file
          ? 'Once the new pages are ready, the previous edition will be permanently removed.'
          : 'The newspaper will disappear from the homepage. This cannot be undone.'}
        confirmLabel={confirmedChange?.file ? 'Replace' : 'Remove'}
        destructive={!confirmedChange?.file}
        onConfirm={() => { if (confirmedChange) save.mutate(confirmedChange); }}
      />
    </details>
  );
}
