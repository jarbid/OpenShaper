import { describe, expect, it, vi } from 'vitest';
import { configuredProvider, handleNewsletter, isPlausibleEmail } from './newsletter';
import type { NewsletterEnv } from './newsletter';

/**
 * What matters here: the list stays off until it is set up, nobody is signed up
 * without the provider's confirmation step, other sites cannot post to it, and
 * the address goes to the provider and nowhere else.
 */

const SITE = 'https://openshaper.com';
const KIT: NewsletterEnv = {
  NEWSLETTER_PROVIDER: 'kit',
  NEWSLETTER_API_KEY: 'kit-key',
  NEWSLETTER_FORM_ID: '123',
};
const BUTTONDOWN: NewsletterEnv = {
  NEWSLETTER_PROVIDER: 'buttondown',
  NEWSLETTER_API_KEY: 'bd-key',
};

interface Sent {
  url: string;
  init: RequestInit;
}

/** A provider stand-in that answers each call from `answers`, in order. */
function provider(...answers: Response[]) {
  const sent: Sent[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), init: init ?? {} });
    return answers.shift() ?? new Response('{}', { status: 200 });
  });
  return { sent, fetcher: fetcher as unknown as typeof fetch };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  const url = new URL(`${SITE}/api/newsletter/subscribe`);
  return {
    url,
    request: new Request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: SITE, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  };
}

async function subscribe(env: NewsletterEnv, body: unknown, fetcher: typeof fetch, headers = {}) {
  const { request, url } = post(body, headers);
  const res = await handleNewsletter(request, url, env, fetcher);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe('status', () => {
  const status = async (env: NewsletterEnv) => {
    const url = new URL(`${SITE}/api/newsletter/status`);
    const res = await handleNewsletter(new Request(url), url, env);
    return (await res.json()) as { enabled: boolean };
  };

  it('is off until a provider, a key and (for Kit) a form are all set', async () => {
    expect((await status({})).enabled).toBe(false);
    expect((await status({ NEWSLETTER_PROVIDER: 'kit', NEWSLETTER_API_KEY: 'k' })).enabled).toBe(
      false,
    );
    expect(
      (await status({ NEWSLETTER_PROVIDER: 'mystery', NEWSLETTER_API_KEY: 'k' })).enabled,
    ).toBe(false);
    expect((await status(KIT)).enabled).toBe(true);
    expect((await status(BUTTONDOWN)).enabled).toBe(true);
  });

  it('picks the configured provider', () => {
    expect(configuredProvider(KIT)).toBe('kit');
    expect(configuredProvider(BUTTONDOWN)).toBe('buttondown');
    expect(configuredProvider({ NEWSLETTER_PROVIDER: 'kit', NEWSLETTER_FORM_ID: '1' })).toBeNull();
  });

  it('stays off while paused, and comes back when the pause is lifted', async () => {
    expect(configuredProvider({ ...KIT, NEWSLETTER_PAUSED: 'true' })).toBeNull();
    expect((await status({ ...KIT, NEWSLETTER_PAUSED: 'true' })).enabled).toBe(false);
    expect(configuredProvider({ ...KIT, NEWSLETTER_PAUSED: 'false' })).toBe('kit');
  });
});

describe('subscribe', () => {
  it('answers not_configured, and calls nobody, before the list is set up', async () => {
    const p = provider();
    const res = await subscribe({}, { email: 'shaper@example.com' }, p.fetcher);
    expect(res).toEqual({ status: 503, body: { ok: false, error: 'not_configured' } });
    expect(p.sent).toHaveLength(0);
  });

  it('turns away a post from another site', async () => {
    const p = provider();
    const res = await subscribe(KIT, { email: 'shaper@example.com' }, p.fetcher, {
      Origin: 'https://elsewhere.example',
    });
    expect(res.status).toBe(403);
    expect(p.sent).toHaveLength(0);
  });

  it.each(['', 'not-an-email', 'a@b', 'two words@example.com', `${'x'.repeat(250)}@example.com`])(
    'rejects %j as invalid without calling the provider',
    async (email) => {
      const p = provider();
      const res = await subscribe(KIT, { email }, p.fetcher);
      expect(res).toEqual({ status: 400, body: { ok: false, error: 'invalid' } });
      expect(p.sent).toHaveLength(0);
    },
  );

  it('rejects a body that is not the expected JSON', async () => {
    const p = provider();
    expect((await subscribe(KIT, 'nonsense', p.fetcher)).status).toBe(400);
    expect((await subscribe(KIT, { mail: 'x@example.com' }, p.fetcher)).status).toBe(400);
    expect(p.sent).toHaveLength(0);
  });

  it('quietly drops a bot that filled the hidden field', async () => {
    const p = provider();
    const res = await subscribe(KIT, { email: 'bot@example.com', company: 'Acme' }, p.fetcher);
    expect(res).toEqual({ status: 200, body: { ok: true } });
    expect(p.sent).toHaveLength(0);
  });

  it('Kit: creates the subscriber unconfirmed, then adds them to the form', async () => {
    const p = provider(new Response('{}', { status: 201 }), new Response('{}', { status: 201 }));
    const res = await subscribe(
      KIT,
      { email: '  shaper@example.com ', source: 'export_panel' },
      p.fetcher,
    );
    expect(res).toEqual({ status: 200, body: { ok: true } });
    expect(p.sent.map((s) => s.url)).toEqual([
      'https://api.kit.com/v4/subscribers',
      'https://api.kit.com/v4/forms/123/subscribers',
    ]);
    expect(JSON.parse(String(p.sent[0]!.init.body))).toEqual({
      email_address: 'shaper@example.com',
      state: 'inactive',
    });
    expect(JSON.parse(String(p.sent[1]!.init.body))).toEqual({
      email_address: 'shaper@example.com',
      referrer: `${SITE}/?signup=export_panel`,
    });
    expect((p.sent[0]!.init.headers as Record<string, string>)['X-Kit-Api-Key']).toBe('kit-key');
  });

  it('Kit: someone already on the form is a success', async () => {
    const p = provider(new Response('{}', { status: 200 }), new Response('{}', { status: 200 }));
    expect((await subscribe(KIT, { email: 'shaper@example.com' }, p.fetcher)).status).toBe(200);
  });

  it('Kit: an address Kit refuses is invalid; anything else is a provider error', async () => {
    const refused = provider(new Response('{}', { status: 422 }));
    expect((await subscribe(KIT, { email: 'shaper@example.com' }, refused.fetcher)).body).toEqual({
      ok: false,
      error: 'invalid',
    });
    const down = provider(new Response('{}', { status: 500 }));
    expect(await subscribe(KIT, { email: 'shaper@example.com' }, down.fetcher)).toEqual({
      status: 502,
      body: { ok: false, error: 'provider' },
    });
  });

  it('Buttondown: one call, tagged with where they signed up', async () => {
    const p = provider(new Response('{}', { status: 201 }));
    const res = await subscribe(
      BUTTONDOWN,
      { email: 'shaper@example.com', source: 'whats_new' },
      p.fetcher,
    );
    expect(res.status).toBe(200);
    expect(p.sent[0]!.url).toBe('https://api.buttondown.com/v1/subscribers');
    expect(JSON.parse(String(p.sent[0]!.init.body))).toEqual({
      email_address: 'shaper@example.com',
      tags: ['whats_new'],
      referrer_url: `${SITE}/?signup=whats_new`,
    });
    expect((p.sent[0]!.init.headers as Record<string, string>).Authorization).toBe('Token bd-key');
  });

  it('Buttondown: "already subscribed" reads as success, so the form reveals nothing', async () => {
    const p = provider(
      new Response(JSON.stringify({ code: 'email_already_exists' }), { status: 400 }),
    );
    expect((await subscribe(BUTTONDOWN, { email: 'a@example.com' }, p.fetcher)).status).toBe(200);
  });

  it('files an unknown source under footer rather than passing it on', async () => {
    const p = provider(new Response('{}', { status: 201 }));
    await subscribe(BUTTONDOWN, { email: 'a@example.com', source: '<script>' }, p.fetcher);
    expect(JSON.parse(String(p.sent[0]!.init.body)).tags).toEqual(['footer']);
  });

  it('treats a provider that never answers as a provider error', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;
    expect(await subscribe(KIT, { email: 'a@example.com' }, fetcher)).toEqual({
      status: 502,
      body: { ok: false, error: 'provider' },
    });
  });

  it('only answers POST', async () => {
    const url = new URL(`${SITE}/api/newsletter/subscribe`);
    const res = await handleNewsletter(new Request(url), url, KIT);
    expect(res.status).toBe(405);
  });
});

describe('isPlausibleEmail', () => {
  it('accepts ordinary addresses', () => {
    expect(isPlausibleEmail('shaper@example.com')).toBe(true);
    expect(isPlausibleEmail('first.last+boards@mail.example.com.au')).toBe(true);
  });
});
