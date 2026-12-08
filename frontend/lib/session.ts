'use client';

import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cms, CmsError, type Account } from '@/lib/cms';

const sessionKey = ['identity', 'session'] as const;
function notifyOtherTabs() {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('up24-identity');
  channel.postMessage({ type: 'identity-changed', version: 1 });
  channel.close();
}
async function session(signal?: AbortSignal) {
  try {
    return await cms<Account>('auth/me', 'GET', undefined, { signal });
  } catch (error) {
    if (error instanceof CmsError && error.status === 401) return null;
    throw error;
  }
}
export function useSession() {
  const client = useQueryClient();
  const result = useQuery<Account | null, CmsError>({
    queryKey: sessionKey,
    queryFn: ({ signal }) => session(signal),
    staleTime: 15_000,
  });
  const setAccount = useCallback(
    async (account: Account | null) => {
      await Promise.all([
        client.cancelQueries({ queryKey: sessionKey }),
        client.cancelQueries({ queryKey: ['newsroom'] }),
      ]);
      client.removeQueries({ queryKey: ['newsroom'] });
      client.setQueryData(sessionKey, account);
      notifyOtherTabs();
    },
    [client],
  );
  async function signOut(everywhere = false) {
    await cms(everywhere ? 'auth/logout-all' : 'auth/logout', 'POST');
    await setAccount(null);
  }
  return { ...result, setAccount, signOut };
}
export function useNewsroomResource<T>(
  account: Account | null | undefined,
  path: string,
  permitted = true,
  options?: { refetchInterval?: number | false | ((data: T | undefined) => number | false); keepPage?: boolean },
) {
  const client = useQueryClient();
  const query = newsroomQuery<T>(account?.id, path);
  const { refetchInterval } = options ?? {};
  const result = useQuery<T, CmsError>({
    ...query,
    enabled: Boolean(account && permitted),
    refetchInterval: typeof refetchInterval === 'function' ? (current) => refetchInterval(current.state.data) : refetchInterval,
    placeholderData: options?.keepPage
      ? (data, previous) => previous?.queryKey[1] === account?.id ? data : undefined
      : undefined,
  });
  const refresh = useCallback(
    () => (account && permitted ? result.refetch() : Promise.resolve(undefined)),
    [account, permitted, result.refetch],
  );
  return { ...result, refetch: refresh, setData: (data: T) => client.setQueryData(query.queryKey, data) };
}

export function newsroomQuery<T>(accountId: Account['id'] | undefined, path: string) {
  return {
    queryKey: ['newsroom', accountId, path] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) => cms<T>(path, 'GET', undefined, { signal }),
  };
}
