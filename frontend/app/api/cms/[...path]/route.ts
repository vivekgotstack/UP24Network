import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { NEWSPAPER_MAX_BYTES } from '@/lib/newspaper';
import {
  allowedBrowserOrigin,
  backendRequestHeaders,
  readLimitedBody,
} from '@/lib/server/browser-boundary';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ path: string[] }> };
const MAX_BODY_BYTES = 512 * 1024;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const REVIEW_BATCH = `admin/article-reviews/batches/${UUID}/[0-9]{4}-[0-9]{2}-[0-9]{2}`;
const ARTICLE_VIEW = /^articles\/([\p{L}\p{N}\p{M}_-]{1,500})\/view$/u;
const ARTICLE_RESOURCE = new RegExp(`^admin/articles/${UUID}$`, 'i');
const NEWSPAPER_UPLOAD = new RegExp(`^admin/publication/newspaper/(?:new|${UUID})$`, 'i');
const ARTICLE_REVIEW = new RegExp(`^admin/articles/${UUID}/review$`, 'i');
const EDITOR_PUBLICATION = new RegExp(`^admin/articles/(?:${UUID}/)?editor-publication$`, 'i');
const endpoints: [RegExp, string[]][] = [
  [/^auth\/(csrf|me|session|workflow)$/, ['GET']],
  [/^auth\/(login|register|logout|logout-all|refresh)$/, ['POST']],
  [/^auth\/newsroom\/(code|verify)$/, ['POST']],
  [/^auth\/password\/(request|reset)$/, ['POST']],
  [/^publication\/contact$/, ['POST']],
  [/^publication\/newsletter$/, ['POST']],
  [ARTICLE_VIEW, ['POST']],
  [/^admin\/articles$/, ['GET', 'POST']],
  [/^admin\/articles\/browse$/, ['GET']],
  [/^admin\/articles\/leads$/, ['GET']],
  [ARTICLE_RESOURCE, ['GET', 'PUT', 'DELETE']],
  [new RegExp(`^admin/articles/${UUID}/lifecycle$`, 'i'), ['POST']],
  [new RegExp(`^admin/articles/${UUID}/revisions$`, 'i'), ['GET']],
  [new RegExp(`^admin/articles/${UUID}/revisions/[0-9]+$`, 'i'), ['GET']],
  [new RegExp(`^admin/articles/${UUID}/revisions/[0-9]+/restore$`, 'i'), ['POST']],
  [new RegExp(`^admin/articles/${UUID}/publication$`, 'i'), ['POST']],
  [new RegExp(`^admin/articles/${UUID}/lead$`, 'i'), ['PUT']],
  [new RegExp(`^admin/articles/${UUID}/continuations$`, 'i'), ['POST']],
  [ARTICLE_REVIEW, ['GET', 'POST']],
  [EDITOR_PUBLICATION, ['POST']],
  [/^admin\/article-reviews$/, ['GET']],
  [new RegExp(`^admin/article-reviews/${UUID}$`, 'i'), ['GET']],
  [new RegExp(`^admin/article-reviews/${UUID}/return$`, 'i'), ['POST']],
  [/^admin\/article-reviews\/batches$/, ['GET']],
  [/^admin\/readership$/, ['GET']],
  [new RegExp(`^${REVIEW_BATCH}$`, 'i'), ['GET']],
  [new RegExp(`^${REVIEW_BATCH}/(approve|reward)$`, 'i'), ['POST']],
  [/^admin\/accounts$/, ['GET', 'POST']],
  [/^admin\/accounts\/browse$/, ['GET']],
  [new RegExp(`^admin/accounts/${UUID}$`, 'i'), ['PATCH', 'DELETE']],
  [new RegExp(`^admin/accounts/${UUID}/profile$`, 'i'), ['PATCH']],
  [new RegExp(`^admin/accounts/${UUID}/sessions/revoke$`, 'i'), ['POST']],
  [new RegExp(`^admin/articles/${UUID}/activity$`, 'i'), ['GET']],
  [new RegExp(`^admin/accounts/${UUID}/workflow$`, 'i'), ['GET', 'PUT']],
  [/^admin\/publication\/settings$/, ['GET', 'PUT']],
  [/^admin\/publication\/newspaper$/, ['GET']],
  [NEWSPAPER_UPLOAD, ['PUT', 'DELETE']],
  [/^admin\/publication\/breaking-ticker$/, ['GET', 'PUT']],
  [/^admin\/publication\/pages$/, ['GET']],
  [/^admin\/publication\/pages\/[a-z-]+$/, ['PUT']],
  [/^admin\/publication\/inbox$/, ['GET']],
  [new RegExp(`^admin/publication/inbox/${UUID}$`, 'i'), ['PATCH', 'DELETE']],
  [new RegExp(`^admin/publication/inbox/${UUID}/preservation$`, 'i'), ['PATCH']],
  [/^admin\/media$/, ['GET']],
  [/^admin\/media\/storage$/, ['GET', 'PUT']],
  [/^admin\/media\/storage\/sync$/, ['POST']],
  [/^admin\/media\/storage\/migration$/, ['GET', 'POST']],
  [/^admin\/media\/[a-f0-9]{64}\/retention$/, ['PATCH']],
  [/^admin\/media\/[a-f0-9]{64}\/keep$/, ['PUT']],
  [/^admin\/media\/[a-f0-9]{64}$/, ['DELETE']],
  [/^admin\/assist\/video$/, ['POST']],
  [/^admin\/operations\/jobs$/, ['GET']],
  [/^admin\/operations\/services$/, ['GET']],
  [/^admin\/videos$/, ['GET']],
  [/^admin\/videos\/tickets$/, ['POST']],
  [new RegExp(`^admin/videos/${UUID}$`, 'i'), ['GET', 'DELETE']],
  [new RegExp(`^admin/videos/${UUID}/(complete|retry)$`, 'i'), ['POST']],
  [new RegExp(`^admin/videos/${UUID}/keep$`, 'i'), ['PUT']],
  [/^admin\/automations$/, ['GET']],
  [/^admin\/automations\/youtube\/feed$/, ['GET', 'PUT']],
  [/^admin\/automations\/aqi\/locations$/, ['GET']],
  [/^admin\/automations\/(youtube|rashifal|aqi|review-notices)$/, ['PATCH']],
  [/^admin\/automations\/(youtube|rashifal|aqi|review-notices)\/run$/, ['POST']],
];
function problem(detail: string, status: number, headers?: HeadersInit) {
  const response = NextResponse.json({ detail }, { status, headers });
  response.headers.set('cache-control', 'no-store');
  return response;
}
async function proxy(request: NextRequest, context: Context) {
  const path = (await context.params).path.join('/');
  const endpoint = endpoints.find(([pattern]) => pattern.test(path));
  if (!endpoint) return problem('Not found', 404);
  if (!endpoint[1].includes(request.method))
    return problem('Method not allowed', 405, { Allow: endpoint[1].join(', ') });
  const articleView = ARTICLE_VIEW.exec(path);
  if (request.nextUrl.search) {
    const allowed =
      path === 'admin/articles/browse'
        ? ['status', 'q', 'page', 'size']
        : path === 'admin/accounts/browse'
          ? ['scope', 'q', 'page', 'size']
          : path === 'admin/publication/inbox'
            ? ['page', 'open', 'topic', 'reference']
            : path === 'admin/article-reviews'
              ? ['page', 'state']
              : path === 'admin/article-reviews/batches'
                ? ['page']
                : path === 'admin/readership'
                  ? ['year', 'month', 'page', 'q']
                  : path === 'admin/media' || path === 'admin/videos'
                    ? ['page', 'size']
                    : [];
    for (const [key, value] of request.nextUrl.searchParams) {
      if (
        !allowed.includes(key) ||
        request.nextUrl.searchParams.getAll(key).length !== 1 ||
        value.length > 200
      )
        return problem('Unsupported query parameters', 400);
      if (
        ['page', 'size'].includes(key) &&
        (!/^[0-9]+$/.test(value) ||
          Number(value) < 1 ||
          Number(value) > (key === 'size' ? 50 : 1000000))
      )
        return problem('Invalid pagination', 400);
    }
  }
  const mutation = request.method !== 'GET';
  if (mutation) {
    if (!allowedBrowserOrigin(request.headers.get('origin')))
      return problem('Invalid request origin', 403);
    if (!request.headers.get('x-csrf-token')) return problem('A CSRF token is required', 403);
  }
  try {
    const articleEdit =
      (request.method === 'POST' &&
        (path === 'admin/articles' ||
          ARTICLE_REVIEW.test(path) ||
          EDITOR_PUBLICATION.test(path))) ||
      (request.method === 'PUT' && ARTICLE_RESOURCE.test(path));
    const maxBodyBytes = articleView
      ? 0
      : path === 'publication/newsletter'
        ? 4096
        : path === 'publication/contact'
          ? 32 * 1024
          : articleEdit
            ? 1536 * 1024
            : MAX_BODY_BYTES;
    const newspaper = request.method === 'PUT' && NEWSPAPER_UPLOAD.test(path);
    if (newspaper && !request.cookies.has('UP24_ACCESS')) return problem('Sign in required', 401);
    const body = mutation ? await readLimitedBody(request, newspaper ? NEWSPAPER_MAX_BYTES : maxBodyBytes) : undefined;
    if (body === null) return problem('Request body is too large', 413);
    const contentType = request.headers.get('content-type')?.split(';')[0].trim();
    if (body?.byteLength) {
      const expectedType =
        newspaper ? 'application/pdf' : path === 'auth/login' ? 'application/x-www-form-urlencoded' : 'application/json';
      if (contentType !== expectedType) return problem('Unsupported request content type', 415);
      if (expectedType === 'application/json') {
        try {
          const json: unknown = JSON.parse(new TextDecoder().decode(body));
          if (!json || typeof json !== 'object' || Array.isArray(json))
            return problem('A JSON object is required', 400);
        } catch {
          return problem('Invalid JSON body', 400);
        }
      }
    }
    // An optional identity check is allowed to return no account. Keep /me and
    // every protected operation strict, including their real 401 responses.
    const session = path === 'auth/session';
    const noSession = () => {
      const result = new NextResponse(null, { status: 204 });
      result.headers.set('cache-control', 'private, no-store');
      if (request.cookies.has('UP24_REFRESH')) result.headers.set('x-up24-renew', '1');
      return result;
    };
    if (session && !request.cookies.has('UP24_ACCESS')) return noSession();
    const headers = backendRequestHeaders(request);
    const upstreamPath = session ? 'auth/me' : articleView ? `articles/${encodeURIComponent(articleView[1])}/view` : path;
    const response = await fetch(
      `${process.env.NEWS_API_URL ?? 'http://127.0.0.1:8080'}/api/${upstreamPath}${request.nextUrl.search}`,
      {
        method: request.method,
        headers,
        cache: 'no-store',
        redirect: 'manual',
        body: body?.byteLength ? body : undefined,
        signal: AbortSignal.timeout(60000),
      },
    );
    if (session && response.status === 401) {
      await response.body?.cancel();
      return noSession();
    }
    if (path === 'admin/article-reviews/batches' && response.status === 404) {
      await response.body?.cancel();
      return problem(
        'The running backend is missing daily editorial reviews. Restart it from the current build.',
        503,
      );
    }
    if (mutation && response.ok) {
      if (
        path === 'admin/publication/settings' ||
        (path.startsWith('admin/articles') && !path.endsWith('/review')) ||
        (path.startsWith('admin/article-reviews/batches/') && path.endsWith('/approve'))
      ) {
        revalidateTag('articles', { expire: 0 });
      }
      if (/^admin\/publication\/(settings|breaking-ticker|pages\/)/.test(path))
        revalidateTag('publication', { expire: 0 });
    }
    const result = new NextResponse(response.body, { status: response.status });
    result.headers.set('cache-control', 'private, no-store');
    const type = response.headers.get('content-type');
    if (type) result.headers.set('content-type', type);
    const retryAfter = response.headers.get('retry-after');
    if (retryAfter) result.headers.set('retry-after', retryAfter);
    for (const cookie of response.headers.getSetCookie())
      result.headers.append('set-cookie', cookie);
    return result;
  } catch {
    return problem('The newsroom service is unavailable. Please try again.', 503);
  }
}
export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
