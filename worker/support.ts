/**
 * Monthly support total, from Buy Me a Coffee webhooks.
 *
 * Two routes on the site's own Worker, so the app reads them same-origin:
 *
 * - `POST /api/support/webhook` — Buy Me a Coffee calls this on every gift,
 *   refund and membership change. The signature is checked against
 *   BMC_WEBHOOK_SECRET before anything is read.
 * - `GET /api/support/stats` — public JSON the in-app bar reads:
 *   `{ month, total, supporters, currency }`.
 *
 * What is kept, in one KV key: per-month sums and counts of one-off gifts, and
 * the monthly amount of each active membership keyed by Buy Me a Coffee's own
 * subscription id. No names, emails, messages or supporter ids are ever stored —
 * the payloads carry all of them, and they are dropped on the floor here.
 *
 * Inert until set up: without the SUPPORT_KV binding the stats route 404s (the
 * bar hides) and the webhook answers 503. Setup is in docs/design/donations.md.
 *
 * Known limit: KV has no atomic update, so two webhooks landing in the same
 * instant can lose one of them. For a progress bar fed by a few gifts a month
 * that is an acceptable trade for staying on the free tier with no new service.
 */

export const SUPPORT_PREFIX = '/api/support';

/** The slice of Cloudflare's KVNamespace this file uses. */
export interface SupportKV {
  get(key: string, type: 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface SupportEnv {
  /** Absent until the namespace is created and bound in wrangler.toml. */
  SUPPORT_KV?: SupportKV;
  /** `wrangler secret put BMC_WEBHOOK_SECRET`, from Buy Me a Coffee's webhook page. */
  BMC_WEBHOOK_SECRET?: string;
  /** Currency to report before the first gift arrives, e.g. `AUD`. Defaults to USD. */
  SUPPORT_CURRENCY?: string;
}

const LEDGER_KEY = 'support:v1';
/** Buy Me a Coffee retries a failed delivery up to 4 times; a week covers them all. */
const SEEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const MONTHS_KEPT = 3;
const MAX_BODY_BYTES = 64 * 1024;

export interface Ledger {
  currency: string | null;
  /** `YYYY-MM` (UTC) -> one-off gifts that month. */
  months: Record<string, { amount: number; gifts: number }>;
  /** `membership:<id>` / `recurring:<id>` -> monthly amount, active ones only. */
  recurring: Record<string, number>;
}

export const EMPTY_LEDGER: Ledger = { currency: null, months: {}, recurring: {} };

export function isSupportPath(pathname: string): boolean {
  return pathname === SUPPORT_PREFIX || pathname.startsWith(`${SUPPORT_PREFIX}/`);
}

export async function handleSupport(
  request: Request,
  url: URL,
  env: SupportEnv,
): Promise<Response> {
  const route = url.pathname.slice(SUPPORT_PREFIX.length);
  if (route === '/stats') {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET' && request.method !== 'HEAD') return status(405);
    return stats(env);
  }
  if (route === '/webhook') {
    if (request.method !== 'POST') return status(405);
    return webhook(request, env);
  }
  return status(404);
}

// --- stats

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
};

async function stats(env: SupportEnv): Promise<Response> {
  if (!env.SUPPORT_KV) return status(404);
  const ledger = readLedger(await env.SUPPORT_KV.get(LEDGER_KEY, 'json'));
  const body = summarize(ledger, new Date(), env.SUPPORT_CURRENCY);
  return new Response(JSON.stringify(body), {
    headers: {
      ...CORS,
      'Content-Type': 'application/json',
      // A few minutes stale is fine for a progress bar, and keeps KV reads low.
      'Cache-Control': 'public, max-age=300',
    },
  });
}

export function summarize(ledger: Ledger, now: Date, fallbackCurrency?: string) {
  const month = monthOf(now.getTime());
  const oneOff = ledger.months[month] ?? { amount: 0, gifts: 0 };
  const monthly = Object.values(ledger.recurring);
  const total = oneOff.amount + monthly.reduce((a, b) => a + b, 0);
  return {
    month,
    total: round2(total),
    supporters: oneOff.gifts + monthly.length,
    currency: ledger.currency ?? normalizeCurrency(fallbackCurrency) ?? 'USD',
  };
}

// --- webhook

async function webhook(request: Request, env: SupportEnv): Promise<Response> {
  if (!env.SUPPORT_KV || !env.BMC_WEBHOOK_SECRET) return status(503);
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return status(413);
  const signature = request.headers.get('x-signature-sha256') ?? '';
  if (!(await verifySignature(env.BMC_WEBHOOK_SECRET, body, signature))) return status(401);

  let event: WebhookEvent;
  try {
    event = JSON.parse(body) as WebhookEvent;
  } catch {
    return status(400);
  }
  // Dashboard "send test" events prove the URL and secret work; they are not money.
  if (event.live_mode === false) return json({ ok: true, counted: false, reason: 'test' });

  const seenKey = `seen:${String(event.event_id)}`;
  if (event.event_id !== undefined && (await env.SUPPORT_KV.get(seenKey, 'json'))) {
    return json({ ok: true, counted: false, reason: 'duplicate' });
  }

  const before = readLedger(await env.SUPPORT_KV.get(LEDGER_KEY, 'json'));
  const after = applyEvent(before, event);
  if (after !== before) await env.SUPPORT_KV.put(LEDGER_KEY, JSON.stringify(after));
  if (event.event_id !== undefined) {
    await env.SUPPORT_KV.put(seenKey, 'true', { expirationTtl: SEEN_TTL_SECONDS });
  }
  return json({ ok: true, counted: after !== before });
}

/** The envelope and the few payload fields this file reads. Everything else is ignored. */
export interface WebhookEvent {
  event_id?: number | string;
  type?: string;
  live_mode?: boolean;
  created?: number;
  data?: {
    id?: number | string;
    amount?: number;
    currency?: string;
    created_at?: number;
    status?: string;
    duration_type?: string;
  };
}

/**
 * Pure: the ledger after one event. Returns the same object when the event
 * changes nothing (unknown type, bad amount, another currency), so the caller
 * can skip the write.
 */
export function applyEvent(ledger: Ledger, event: WebhookEvent): Ledger {
  const d = event.data;
  if (!d || typeof event.type !== 'string') return ledger;
  const currency = normalizeCurrency(d.currency);
  // One bar, one currency. A gift in another one is left out rather than added
  // as if it were the same money.
  if (currency && ledger.currency && currency !== ledger.currency) return ledger;
  const withCurrency = (l: Ledger): Ledger => ({ ...l, currency: l.currency ?? currency });

  switch (event.type) {
    case 'donation.created':
    case 'donation.refunded': {
      const amount = positive(d.amount);
      if (amount === null) return ledger;
      const at = timestampMs(d.created_at) ?? timestampMs(event.created) ?? Date.now();
      const month = monthOf(at);
      const sign = event.type === 'donation.created' ? 1 : -1;
      const cur = ledger.months[month] ?? { amount: 0, gifts: 0 };
      const next = {
        amount: Math.max(0, round2(cur.amount + sign * amount)),
        gifts: Math.max(0, cur.gifts + sign),
      };
      return withCurrency({ ...ledger, months: prune({ ...ledger.months, [month]: next }) });
    }
    case 'membership.started':
    case 'membership.updated':
    case 'membership.cancelled':
    case 'membership.paused':
    case 'recurring_donation.started':
    case 'recurring_donation.updated':
    case 'recurring_donation.cancelled': {
      if (d.id === undefined || d.id === null) return ledger;
      const key = `${event.type.split('.')[0]}:${String(d.id)}`;
      const recurring = { ...ledger.recurring };
      const monthly = monthlyAmount(d.amount, d.duration_type);
      const active =
        !event.type.endsWith('.cancelled') &&
        !event.type.endsWith('.paused') &&
        (d.status === undefined || d.status === 'active');
      if (active && monthly !== null) recurring[key] = monthly;
      else if (key in recurring) delete recurring[key];
      else return ledger;
      return withCurrency({ ...ledger, recurring });
    }
    default:
      return ledger;
  }
}

export function readLedger(raw: unknown): Ledger {
  if (!raw || typeof raw !== 'object') return EMPTY_LEDGER;
  const r = raw as Partial<Ledger>;
  return {
    currency: typeof r.currency === 'string' ? r.currency : null,
    months: r.months && typeof r.months === 'object' ? r.months : {},
    recurring: r.recurring && typeof r.recurring === 'object' ? r.recurring : {},
  };
}

// --- signature

/**
 * Buy Me a Coffee signs the raw body with HMAC-SHA256 and sends the hex digest
 * in `x-signature-sha256`. `crypto.subtle.verify` compares in constant time.
 */
export async function verifySignature(secret: string, body: string, hex: string): Promise<boolean> {
  const sig = hexToBytes(hex.trim());
  if (!sig) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify('HMAC', key, sig, enc.encode(body));
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length !== 64 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

// --- helpers

function monthOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

/** Buy Me a Coffee sends Unix seconds; tolerate milliseconds too. */
function timestampMs(t: unknown): number | null {
  if (typeof t !== 'number' || !Number.isFinite(t) || t <= 0) return null;
  return t < 1e12 ? t * 1000 : t;
}

function positive(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

function monthlyAmount(amount: unknown, duration: unknown): number | null {
  const a = positive(amount);
  if (a === null) return null;
  return round2(duration === 'year' ? a / 12 : a);
}

function normalizeCurrency(c: unknown): string | null {
  if (typeof c !== 'string') return null;
  const up = c.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(up) ? up : null;
}

function prune(months: Ledger['months']): Ledger['months'] {
  const keep = Object.keys(months).sort().slice(-MONTHS_KEPT);
  return Object.fromEntries(keep.map((k) => [k, months[k]!]));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function json(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { 'Content-Type': 'application/json' },
  });
}

function status(code: number): Response {
  return new Response(null, { status: code });
}
