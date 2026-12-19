export type Role = 'ADMIN' | 'EDITOR' | 'REPORTER' | 'SUBSCRIBER';
export type Account = {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  enabled?: boolean;
  version?: number;
  newsroomEligible?: boolean;
  newsroomAccess?: boolean;
};

export class CmsError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly problemType?: string,
  ) {
    super(message);
    this.name = 'CmsError';
  }
}

export async function csrfHeaders(signal?: AbortSignal) {
  const response = await fetch('/api/cms/auth/csrf', {
    cache: 'no-store',
    signal: signal ?? AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new CmsError(response.status, 'The newsroom service is unavailable. Please try again.');
  const csrf: { headerName: string; token: string } = await response.json();
  return new Headers({ [csrf.headerName]: csrf.token });
}

let renewal: Promise<boolean> | undefined;
let localAuthQueue: Promise<unknown> = Promise.resolve();

/** Serialize cookie-changing responses, including refresh, across browser tabs. */
async function withAuthCookieLock<T>(action: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks)
    return await navigator.locks.request('up24-login-renewal', action);
  const pending = localAuthQueue.then(action, action);
  localAuthQueue = pending.then(
    () => undefined,
    () => undefined,
  );
  return await pending;
}

/** Check inside the lock so a second tab sees cookies rotated by the first. */
export function currentSession(signal?: AbortSignal): Promise<Account | null> {
  return withAuthCookieLock(async () => {
    const check = () => {
      const timeout = AbortSignal.timeout(30_000);
      return fetch('/api/cms/auth/session', {
        cache: 'no-store',
        signal:
          signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal ?? timeout),
      });
    };
    try {
      let current = await check();
      if (current.status === 204 && current.headers.get('x-up24-renew') === '1') {
        // Once started, token rotation must outlive the component requesting it.
        const response = await fetch('/api/cms/auth/refresh', {
          method: 'POST',
          headers: await csrfHeaders(),
          cache: 'no-store',
          signal: AbortSignal.timeout(60_000),
        });
        if (response.status === 401) return null;
        if (!response.ok)
          throw new CmsError(response.status, 'Your account could not be refreshed.');
        current = await check();
      }
      if (current.status === 204) return null;
      if (!current.ok) throw new CmsError(current.status, 'Your account could not be checked.');
      return (await current.json()) as Account;
    } catch (error) {
      if (signal?.aborted || error instanceof CmsError) throw error;
      throw new CmsError(
        503,
        'Your account could not be checked. Check your connection and retry.',
      );
    }
  });
}

export function renewLogin(): Promise<boolean> {
  if (renewal) return renewal;
  renewal = currentSession()
    .then(Boolean)
    .finally(() => {
      renewal = undefined;
    });
  return renewal;
}

export async function cms<T>(
  path: string,
  method = 'GET',
  body?: object | URLSearchParams,
  options?: { signal?: AbortSignal },
): Promise<T> {
  const headers = new Headers();
  const form = body instanceof URLSearchParams;
  const pdf = body instanceof Blob;
  if (body)
    headers.set('content-type', pdf ? 'application/pdf' : form ? 'application/x-www-form-urlencoded' : 'application/json');
  let response: Response;
  const send = async () => {
    // Password login and OTP can rotate CSRF cookies. Read the proof immediately
    // before every send, including the retry after renewing expired credentials.
    if (method !== 'GET') {
      const proof = await csrfHeaders(options?.signal);
      proof.forEach((value, key) => headers.set(key, value));
    }
    return fetch(`/api/cms/${path}`, {
      method,
      headers,
      cache: 'no-store',
      signal: options?.signal ?? AbortSignal.timeout(75_000),
      body: pdf || form ? body : body ? JSON.stringify(body) : undefined,
    });
  };
  const sendRequest = () =>
    method !== 'GET' && path.startsWith('auth/') ? withAuthCookieLock(send) : send();
  try {
    response = await sendRequest();
    if (
      response.status === 401 &&
      ![
        'auth/login',
        'auth/register',
        'auth/refresh',
        'auth/logout',
        'auth/password/request',
        'auth/password/reset',
      ].includes(path) &&
      (await renewLogin())
    )
      response = await sendRequest();
  } catch (error) {
    if (options?.signal?.aborted || error instanceof CmsError) throw error;
    throw new CmsError(503, 'The newsroom service is unavailable. Please try again.');
  }
  if (!response.ok) {
    let problemType: string | undefined;
    let detail =
      response.status === 401
        ? 'Your session has ended. Please sign in again.'
        : response.status === 403
          ? 'Your account cannot perform this action. Refresh your session or contact an administrator.'
          : 'The action could not be completed.';
    try {
      const result = await response.json();
      if (typeof result.detail === 'string') detail = result.detail;
      else if (typeof result.message === 'string') detail = result.message;
      if (typeof result.type === 'string') problemType = result.type;
    } catch {}
    throw new CmsError(response.status, detail, problemType);
  }
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new CmsError(
      503,
      'The server response was incomplete. Check the newsroom before retrying.',
    );
  }
}
