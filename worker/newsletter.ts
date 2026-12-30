/**
 * Email updates sign-up, on the site's own Worker.
 *
 * The app never talks to the mailing-list provider itself: every sign-up form
 * posts here, same-origin, and this file holds the provider's API key as a
 * Worker secret and makes the call. Two routes:
 *
 * - `GET /api/newsletter/status` — `{ enabled }`. False until a provider is set
 *   up, and every sign-up form in the app stays hidden while it is, so nothing
 *   half-works before the account exists.
 * - `POST /api/newsletter/subscribe` — `{ email, source }`. Answers
 *   `{ ok: true }`, or `{ ok: false, error }` with one of the `SubscribeError`
 *   codes the app shows a message for.
 *
 * Which provider is a setting, not code: NEWSLETTER_PROVIDER picks one of the
 * adapters below. Both create the subscriber as unconfirmed and leave the
 * provider to send its own confirmation email (double opt-in), so nobody is
 * mailed until they have clicked that link — which also means an address typed
 * in by someone else never ends up on the list.
 *
 * Nothing is stored here, and the address is never logged: it goes to the
 * provider and nowhere else. Setup is in docs/design/newsletter.md.
 */

export const NEWSLETTER_PREFIX = '/api/newsletter';

export type NewsletterProvider = 'kit' | 'buttondown';

export interface NewsletterEnv {
  /** `kit` or `buttondown`. Anything else, or unset, keeps the list off. */
  NEWSLETTER_PROVIDER?: string;
  /** `wrangler secret put NEWSLETTER_API_KEY` — the provider's API key. */
  NEWSLETTER_API_KEY?: string;
  /** Kit only: the id of the form whose confirmation email new subscribers get. */
  NEWSLETTER_FORM_ID?: string;
  /**
   * `"true"` hides every sign-up form while keeping the rest of the setup, for
   * when the provider can't send yet (a new account still in review, say).
   */
  NEWSLETTER_PAUSED?: string;
}

/** Where a sign-up came from. A fixed set, so it stays tidy in the provider and in analytics. */
export const SOURCES = ['export_panel', 'whats_new', 'footer', 'changelog_page'] as const;
export type SignupSource = (typeof SOURCES)[number];

export type SubscribeError = 'invalid' | 'not_configured' | 'provider' | 'bad_request';

const MAX_BODY_BYTES = 4 * 1024;
/** RFC 5321's limit on a whole address. */
const MAX_EMAIL_LENGTH = 254;
const PROVIDER_TIMEOUT_MS = 8000;

const KIT_API = 'https://api.kit.com/v4';
const BUTTONDOWN_API = 'https://api.buttondown.com/v1';

export function isNewsletterPath(pathname: string): boolean {
  return pathname === NEWSLETTER_PREFIX || pathname.startsWith(`${NEWSLETTER_PREFIX}/`);
}

/** The configured provider, or null while the list is off. */
export function configuredProvider(env: NewsletterEnv): NewsletterProvider | null {
  if (!env.NEWSLETTER_API_KEY) return null;
  if (env.NEWSLETTER_PAUSED === 'true') return null;
  if (env.NEWSLETTER_PROVIDER === 'kit') return env.NEWSLETTER_FORM_ID ? 'kit' : null;
  if (env.NEWSLETTER_PROVIDER === 'buttondown') return 'buttondown';
  return null;
}

/**
 * A plausible address: one @, something before it, a dotted domain after it, no
 * spaces. Deliberately loose; the confirmation email is the real check.
 */
export function isPlausibleEmail(email: string): boolean {
  if (email.length > MAX_EMAIL_LENGTH) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email);
}

export async function handleNewsletter(
  request: Request,
  url: URL,
  env: NewsletterEnv,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const route = url.pathname.slice(NEWSLETTER_PREFIX.length);
  if (route === '/status') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ ok: false }, 405);
    return json({ enabled: configuredProvider(env) !== null }, 200, {
      // Short, so turning the list on shows up within minutes.
      'Cache-Control': 'public, max-age=300',
    });
  }
  if (route === '/subscribe') {
    if (request.method !== 'POST') return json({ ok: false }, 405);
    return subscribe(request, url, env, fetcher);
  }
  return json({ ok: false }, 404);
}

async function subscribe(
  request: Request,
  url: URL,
  env: NewsletterEnv,
  fetcher: typeof fetch,
): Promise<Response> {
  // Only the site's own pages may post here. Browsers always send Origin on a
  // cross-site POST, so another site cannot use this endpoint to sign people up.
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return fail('bad_request', 403);

  const parsed = await readBody(request);
  if (!parsed) return fail('bad_request', 400);

  // A hidden field real people never see. Bots that fill every input get a
  // cheerful "ok" and nothing else, so they learn nothing.
  if (parsed.company) return json({ ok: true }, 200);

  const email = parsed.email.trim();
  if (!isPlausibleEmail(email)) return fail('invalid', 400);

  const provider = configuredProvider(env);
  if (!provider) return fail('not_configured', 503);

  const source: SignupSource = (SOURCES as readonly string[]).includes(parsed.source)
    ? (parsed.source as SignupSource)
    : 'footer';
  const referrer = `${url.origin}/?signup=${source}`;

  const result =
    provider === 'kit'
      ? await subscribeKit(fetcher, env, email, referrer)
      : await subscribeButtondown(fetcher, env, email, source, referrer);
  if (result === 'ok') return json({ ok: true }, 200);
  return fail(result, result === 'invalid' ? 400 : 502);
}

async function readBody(
  request: Request,
): Promise<{ email: string; source: string; company: string } | null> {
  const length = Number(request.headers.get('Content-Length') ?? '0');
  if (length > MAX_BODY_BYTES) return null;
  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (text.length > MAX_BODY_BYTES) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.email !== 'string') return null;
  return {
    email: r.email,
    source: typeof r.source === 'string' ? r.source : '',
    company: typeof r.company === 'string' ? r.company : '',
  };
}

type ProviderResult = 'ok' | 'invalid' | 'provider';

/**
 * Kit (v4 API): create the subscriber as `inactive`, then add them to the form.
 * The form's own double opt-in setting sends the confirmation email, and Kit
 * only counts them once they click it. Creating is an upsert, so someone who is
 * already on the list stays as they are.
 */
async function subscribeKit(
  fetcher: typeof fetch,
  env: NewsletterEnv,
  email: string,
  referrer: string,
): Promise<ProviderResult> {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Kit-Api-Key': env.NEWSLETTER_API_KEY ?? '',
  };
  const created = await call(fetcher, `${KIT_API}/subscribers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email_address: email, state: 'inactive' }),
  });
  if (!created) return 'provider';
  if (created.status === 422) return 'invalid';
  if (!created.ok) return 'provider';

  const formId = encodeURIComponent(env.NEWSLETTER_FORM_ID ?? '');
  const added = await call(fetcher, `${KIT_API}/forms/${formId}/subscribers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email_address: email, referrer }),
  });
  if (!added) return 'provider';
  // 201 added, 200 already on the form: either way they are where they should be.
  if (added.ok) return 'ok';
  return 'provider';
}

/**
 * Buttondown: one call. New subscribers are unconfirmed and get Buttondown's
 * confirmation email. Someone already on the list is answered as a success, so
 * the form never tells a stranger whether an address is subscribed.
 */
async function subscribeButtondown(
  fetcher: typeof fetch,
  env: NewsletterEnv,
  email: string,
  source: SignupSource,
  referrer: string,
): Promise<ProviderResult> {
  const res = await call(fetcher, `${BUTTONDOWN_API}/subscribers`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Token ${env.NEWSLETTER_API_KEY ?? ''}`,
    },
    body: JSON.stringify({ email_address: email, tags: [source], referrer_url: referrer }),
  });
  if (!res) return 'provider';
  if (res.ok) return 'ok';
  if (res.status === 400 || res.status === 409 || res.status === 422) {
    const code = await errorCode(res);
    if (code.includes('already')) return 'ok';
    if (code.includes('invalid') || code.includes('email')) return 'invalid';
  }
  return 'provider';
}

/** The provider's `code` field (or the body text), lower-cased, for matching. */
async function errorCode(res: Response): Promise<string> {
  try {
    const text = (await res.text()).toLowerCase();
    try {
      const body = JSON.parse(text) as { code?: unknown };
      return typeof body.code === 'string' ? body.code : text;
    } catch {
      return text;
    }
  } catch {
    return '';
  }
}

/** One provider request with a timeout; null when it never answered. */
async function call(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    return await fetcher(url, { ...init, signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function fail(error: SubscribeError, statusCode: number): Response {
  return json({ ok: false, error }, statusCode);
}

function json(body: unknown, statusCode: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status: statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  });
}
