import { describe, expect, it } from 'vitest';
import {
  EMPTY_LEDGER,
  applyEvent,
  handleSupport,
  readLedger,
  summarize,
  verifySignature,
} from './support';
import type { Ledger, SupportKV, WebhookEvent } from './support';

/**
 * The webhook moves numbers people see as "money given to this project", so the
 * failure that matters is a wrong total that nobody notices. Pinned here: only
 * signed requests count, retries count once, refunds come back off, test events
 * never count, and nothing that identifies a supporter is ever written.
 */

const SECRET = 'test-secret';

class MemoryKV implements SupportKV {
  store = new Map<string, string>();
  async get(key: string): Promise<unknown> {
    const v = this.store.get(key);
    return v === undefined ? null : JSON.parse(v);
  }
  async put(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }
}

async function sign(body: string, secret = SECRET): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
  return [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const NOW_S = Math.floor(Date.now() / 1000);

function donation(over: Record<string, unknown> = {}, data: WebhookEvent['data'] = {}): object {
  return {
    event_id: 1,
    type: 'donation.created',
    live_mode: true,
    created: NOW_S,
    attempt: 1,
    data: {
      id: 501,
      amount: 15,
      currency: 'AUD',
      created_at: NOW_S,
      supporter_name: 'Kelly',
      supporter_email: 'kelly@example.com',
      supporter_id: 77,
      support_note: 'Love it',
      ...data,
    },
    ...over,
  };
}

async function post(env: { SUPPORT_KV?: SupportKV; BMC_WEBHOOK_SECRET?: string }, event: object) {
  const body = JSON.stringify(event);
  const req = new Request('https://openshaper.com/api/support/webhook', {
    method: 'POST',
    body,
    headers: { 'x-signature-sha256': await sign(body) },
  });
  return handleSupport(req, new URL(req.url), env);
}

async function getStats(env: { SUPPORT_KV?: SupportKV }) {
  const req = new Request('https://openshaper.com/api/support/stats');
  return handleSupport(req, new URL(req.url), env);
}

describe('signature', () => {
  it('accepts the HMAC-SHA256 hex digest of the raw body', async () => {
    expect(await verifySignature(SECRET, '{"a":1}', await sign('{"a":1}'))).toBe(true);
  });

  it('rejects a digest made with another secret, a changed body or junk', async () => {
    expect(await verifySignature(SECRET, '{"a":1}', await sign('{"a":1}', 'other'))).toBe(false);
    expect(await verifySignature(SECRET, '{"a":2}', await sign('{"a":1}'))).toBe(false);
    expect(await verifySignature(SECRET, '{"a":1}', 'not-hex')).toBe(false);
    expect(await verifySignature(SECRET, '{"a":1}', '')).toBe(false);
  });
});

describe('webhook', () => {
  it('counts a signed gift and serves it as this month’s total', async () => {
    const kv = new MemoryKV();
    const env = { SUPPORT_KV: kv, BMC_WEBHOOK_SECRET: SECRET };
    expect((await post(env, donation())).status).toBe(200);
    const stats = (await (await getStats(env)).json()) as Record<string, unknown>;
    expect(stats).toMatchObject({ total: 15, supporters: 1, currency: 'AUD' });
  });

  it('refuses an unsigned or wrongly signed request and stores nothing', async () => {
    const kv = new MemoryKV();
    const req = new Request('https://openshaper.com/api/support/webhook', {
      method: 'POST',
      body: JSON.stringify(donation()),
      headers: { 'x-signature-sha256': await sign('something else') },
    });
    const res = await handleSupport(req, new URL(req.url), {
      SUPPORT_KV: kv,
      BMC_WEBHOOK_SECRET: SECRET,
    });
    expect(res.status).toBe(401);
    expect(kv.store.size).toBe(0);
  });

  it('counts a retried delivery once', async () => {
    const kv = new MemoryKV();
    const env = { SUPPORT_KV: kv, BMC_WEBHOOK_SECRET: SECRET };
    await post(env, donation());
    await post(env, donation({ attempt: 2 }));
    const stats = (await (await getStats(env)).json()) as Record<string, unknown>;
    expect(stats).toMatchObject({ total: 15, supporters: 1 });
  });

  it('acknowledges dashboard test events without counting them', async () => {
    const kv = new MemoryKV();
    const env = { SUPPORT_KV: kv, BMC_WEBHOOK_SECRET: SECRET };
    const res = await post(env, donation({ live_mode: false }));
    expect(res.status).toBe(200);
    expect(kv.store.size).toBe(0);
  });

  it('never writes a supporter’s name, email, id or message', async () => {
    const kv = new MemoryKV();
    const env = { SUPPORT_KV: kv, BMC_WEBHOOK_SECRET: SECRET };
    await post(env, donation());
    const written = [...kv.store.entries()].flat().join(' ');
    for (const secret of ['Kelly', 'kelly@example.com', 'Love it', '"77"', ':77']) {
      expect(written).not.toContain(secret);
    }
  });

  it('is inert until set up: 503 for the webhook, 404 for the stats', async () => {
    expect((await post({}, donation())).status).toBe(503);
    expect((await getStats({})).status).toBe(404);
  });

  it('answers only the two routes, with the right methods', async () => {
    const env = { SUPPORT_KV: new MemoryKV(), BMC_WEBHOOK_SECRET: SECRET };
    const call = (path: string, method = 'GET') => {
      const req = new Request(`https://openshaper.com${path}`, { method });
      return handleSupport(req, new URL(req.url), env);
    };
    expect((await call('/api/support/webhook')).status).toBe(405);
    expect((await call('/api/support/stats', 'POST')).status).toBe(405);
    expect((await call('/api/support/other')).status).toBe(404);
    const stats = await call('/api/support/stats');
    expect(stats.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('ledger', () => {
  const month = new Date().toISOString().slice(0, 7);
  const ev = (type: string, data: WebhookEvent['data']): WebhookEvent => ({ type, data });

  it('takes a refund back off the month it was given in', () => {
    let l: Ledger = EMPTY_LEDGER;
    l = applyEvent(l, ev('donation.created', { amount: 10, currency: 'AUD', created_at: NOW_S }));
    l = applyEvent(l, ev('donation.created', { amount: 5, currency: 'AUD', created_at: NOW_S }));
    l = applyEvent(l, ev('donation.refunded', { amount: 5, currency: 'AUD', created_at: NOW_S }));
    expect(l.months[month]).toEqual({ amount: 10, gifts: 1 });
  });

  it('adds active memberships at their monthly amount and drops them on cancel', () => {
    let l: Ledger = EMPTY_LEDGER;
    const monthly = { id: 9, amount: 5, status: 'active', duration_type: 'month' };
    const yearly = { id: 9, amount: 60, status: 'active', duration_type: 'year' };
    l = applyEvent(l, ev('membership.started', monthly));
    l = applyEvent(l, ev('recurring_donation.started', yearly));
    expect(summarize(l, new Date())).toMatchObject({ total: 10, supporters: 2 });
    l = applyEvent(l, ev('membership.cancelled', { id: 9, amount: 5, status: 'canceled' }));
    expect(summarize(l, new Date())).toMatchObject({ total: 5, supporters: 1 });
  });

  it('leaves out a gift in a second currency rather than adding unlike money', () => {
    let l: Ledger = EMPTY_LEDGER;
    l = applyEvent(l, ev('donation.created', { amount: 10, currency: 'AUD', created_at: NOW_S }));
    const before = l;
    l = applyEvent(l, ev('donation.created', { amount: 10, currency: 'USD', created_at: NOW_S }));
    expect(l).toBe(before);
  });

  it('ignores event types it does not understand', () => {
    const shop = ev('extra_purchase.created', { amount: 20 });
    expect(applyEvent(EMPTY_LEDGER, shop)).toBe(EMPTY_LEDGER);
  });

  it('keeps only the last few months', () => {
    let l: Ledger = EMPTY_LEDGER;
    for (const m of ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05']) {
      const at = Date.parse(`${m}-15T00:00:00Z`) / 1000;
      l = applyEvent(l, ev('donation.created', { amount: 1, currency: 'AUD', created_at: at }));
    }
    expect(Object.keys(l.months)).toEqual(['2026-03', '2026-04', '2026-05']);
  });

  it('reads a missing or corrupt ledger as empty', () => {
    expect(readLedger(null)).toEqual(EMPTY_LEDGER);
    expect(readLedger('nonsense')).toEqual(EMPTY_LEDGER);
  });

  it('reports the configured currency before the first gift', () => {
    expect(summarize(EMPTY_LEDGER, new Date(), 'aud').currency).toBe('AUD');
    expect(summarize(EMPTY_LEDGER, new Date()).currency).toBe('USD');
  });
});
