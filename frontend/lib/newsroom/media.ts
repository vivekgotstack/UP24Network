import { csrfHeaders, currentSession } from '@/lib/cms';

export const photoPagePath = (page: number) => `admin/media?page=${page}&size=24`;

export type MediaAsset = {
  id: string;
  url: string;
  name: string;
  bytes: number;
  originalBytes: number;
  width: number;
  height: number;
  createdAt: string;
  storageBackend: 'LOCAL' | 'S3';
  archiveEligible: boolean;
  version: number;
  retentionSyncPending: boolean;
  keepInLibrary: boolean;
};
export type MediaPage = {
  items: MediaAsset[];
  total: number;
  page: number;
  size: number;
  pages: number;
  storedBytes: number;
  quotaBytes: number;
};
export async function uploadPhotograph(
  file: File,
  keepInLibrary: boolean,
  signal?: AbortSignal,
): Promise<MediaAsset> {
  if (!(await currentSession(signal))?.newsroomAccess)
    throw new Error('Sign in to the newsroom to upload a photograph.');
  const data = new FormData();
  data.set('file', file);
  data.set('keepInLibrary', String(keepInLibrary));
  const response = await fetch('/api/media', {
    method: 'POST',
    headers: await csrfHeaders(signal),
    signal,
    body: data,
    cache: 'no-store',
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.detail ?? 'The image could not be uploaded.');
  return result;
}
