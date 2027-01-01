/**
 * Cloudflare Worker sitting in front of the prerendered static site.
 *
 * It exists for exactly one reason: to proxy PostHog ingestion through our own
 * origin. Pointing `api_host` straight at `us.i.posthog.com` means every
 * visitor running uBlock Origin, Brave shields or Firefox strict mode has
 * their events dropped before they leave the browser — a loss that is
 * invisible from inside PostHog, since blocked events simply never arrive.
 * Same-origin requests are not on those blocklists.
 *
 * Everything that is not the proxy prefix is handed straight back to the
 * static-asset serving that used to be this Worker's entire job, so the
 * site's behaviour (including 404s for unknown paths) is unchanged.
 *
 * See docs/design/analytics.md.
 *
 * It also serves the two small `/api/support/*` routes behind the in-app support
 * bar (see support.ts and docs/design/donations.md), and the `/api/newsletter/*`
 * routes behind the email updates sign-up (see newsletter.ts and
 * docs/design/newsletter.md).
 */
import { handleNewsletter, isNewsletterPath } from './newsletter';
import type { NewsletterEnv } from './newsletter';
import { handleSupport, isSupportPath } from './support';
import type { SupportEnv } from './support';

/** PostHog US cloud: ingestion API. */
const API_HOST = 'us.i.posthog.com';
/** PostHog US cloud: static bundles (recorder.js, surveys.js, toolbar.js). */
const ASSET_HOST = 'us-assets.i.posthog.com';

/**
 * Deliberately not `/analytics`, `/tracking`, `/telemetry` or `/posthog` —
 * those are themselves on blocklists, which would defeat the point. `/edge`
 * reads as ordinary infrastructure and collides with nothing the site serves
 * (every real route is prerendered; see wrangler.toml).
 */
const PROXY_PREFIX = '/edge';

/**
 * The one origin this site is meant to be served from.
 *
 * Everything else — `http://`, `www.` — is redirected to it. Not cosmetic:
 * `localStorage` is partitioned by origin, so a visitor who lands on
 * `http://openshaper.com` gets a *different* storage bucket and is asked for
 * analytics consent again despite having answered on `https://`. The same split
 * makes the absolute `VITE_POSTHOG_HOST` cross-origin, so posthog-js's requests
 * fail CORS and the visit goes unrecorded.
 */
const CANONICAL_HOST = 'openshaper.com';

interface Env extends SupportEnv, NewsletterEnv {
  /** Static-assets binding — the prerendered site in apps/web/dist. */
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

interface ExecutionContext {
  waitUntil: (promise: Promise<unknown>) => void;
}

/** Cloudflare's per-datacentre HTTP cache; absent from the standard lib types. */
declare const caches: { default: Cache };

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const canonical = canonicalRedirect(request, url);
    if (canonical) return canonical;
    const isProxied = url.pathname === PROXY_PREFIX || url.pathname.startsWith(`${PROXY_PREFIX}/`);
    if (isProxied) return proxy(request, url, ctx);
    if (isSupportPath(url.pathname)) return handleSupport(request, url, env);
    if (isNewsletterPath(url.pathname)) return handleNewsletter(request, url, env);
    const asset = await env.ASSETS.fetch(request);
    const page =
      asset.status === 404 && STALE_LOADER_DATA.test(url.pathname) ? emptyLoaderData() : asset;
    return url.hostname === CANONICAL_HOST ? page : withNoindex(page);
  },
};

/**
 * vite-react-ssg's per-build route data: the manifest and one JSON file per page, both
 * named with the build hash. Every deploy replaces them, so a page whose HTML or
 * scripts come from an older build (a browser cache, a tab left open) asks for files
 * that are gone. The 404 has an empty body, `.json()` throws "Unexpected end of JSON
 * input", and the visitor gets "Something didn't load" — on Reload too, because the
 * stale copy is what reloads. Seen on the design guide and the editor in Dec 2026.
 */
const STALE_LOADER_DATA = /^\/static-loader-data(?:-manifest-[a-z0-9]+\.json|\/[\w/.-]+\.json)$/;

/**
 * No route on this site has a loader, so every one of those files holds only nulls
 * (`{"0":null}`). An empty object reads the same way to vite-react-ssg: no data for
 * the page, which then renders. Never cached, so the next build's real file wins.
 */
function emptyLoaderData(): Response {
  return new Response('{}', {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/**
 * Preview deploys (`*.workers.dev` and any other host) serve a full copy of the
 * site. Canonical tags already point at openshaper.com, but a crawler that finds
 * a preview link can still index the copy, so non-production hosts say noindex
 * at the HTTP level too. Production responses pass through untouched.
 */
function withNoindex(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set('X-Robots-Tag', 'noindex');
  return out;
}

/**
 * 301 to the canonical origin, or null if the request is already on it.
 *
 * Scoped to the production hostname on purpose: `*.workers.dev` previews and
 * anything else keep serving themselves rather than bouncing traffic at a
 * domain they are not part of.
 */
function canonicalRedirect(request: Request, url: URL): Response | null {
  const host = url.hostname;
  if (host !== CANONICAL_HOST && host !== `www.${CANONICAL_HOST}`) return null;
  // Cloudflare terminates TLS ahead of the Worker, so the scheme the visitor
  // actually used is the one in CF-Visitor; url.protocol can already read
  // https: on a request that arrived over http.
  const visitorScheme = parseVisitorScheme(request) ?? url.protocol.replace(':', '');
  if (visitorScheme === 'https' && host === CANONICAL_HOST) return null;

  const target = new URL(url);
  target.protocol = 'https:';
  target.hostname = CANONICAL_HOST;
  target.port = '';
  return Response.redirect(target.toString(), 301);
}

/** `CF-Visitor: {"scheme":"http"}` — the visitor's original scheme. */
function parseVisitorScheme(request: Request): string | null {
  const header = request.headers.get('CF-Visitor');
  if (!header) return null;
  try {
    const scheme: unknown = (JSON.parse(header) as { scheme?: unknown }).scheme;
    return typeof scheme === 'string' ? scheme : null;
  } catch {
    return null;
  }
}

async function proxy(request: Request, url: URL, ctx: ExecutionContext): Promise<Response> {
  // Strip the prefix: /edge/e/?ip=1 upstream is /e/?ip=1.
  const path = url.pathname.slice(PROXY_PREFIX.length) || '/';
  // posthog-js fetches its optional bundles from `${api_host}/static/...`,
  // which upstream live on a different host than the ingestion endpoints.
  const isAsset = path.startsWith('/static/');

  const upstream = new URL(url);
  upstream.protocol = 'https:';
  upstream.port = '';
  upstream.hostname = isAsset ? ASSET_HOST : API_HOST;
  upstream.pathname = path;

  // Immutable static bundles: serve from Cloudflare's edge cache so a replay
  // recorder download doesn't cost an origin round-trip per visitor.
  if (isAsset) {
    const hit = await caches.default.match(request);
    if (hit) return hit;
    const fetched = await fetch(upstream.toString(), { method: 'GET' });
    const cacheable = new Response(fetched.body, fetched);
    ctx.waitUntil(caches.default.put(request, cacheable.clone()));
    return cacheable;
  }

  const forwarded = new Request(upstream.toString(), request);
  // Our own first-party cookies are no business of PostHog's, and forwarding
  // them would hand an analytics vendor session state it never asked for.
  forwarded.headers.delete('cookie');
  // Load-bearing for the cookieless baseline, not just for geolocation: the
  // server-side person hash takes the client IP as an input. A Worker's
  // outbound fetch presents Cloudflare's egress IP, so without this every
  // visitor would hash to the *same* person and unique-visitor counts would
  // collapse to 1 — the exact failure this proxy is meant to avoid trading for.
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) forwarded.headers.set('X-Forwarded-For', clientIp);

  return fetch(forwarded);
}
