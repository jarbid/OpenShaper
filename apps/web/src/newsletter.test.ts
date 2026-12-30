import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import * as analytics from './analytics';
import {
  isNewsletterEnabled,
  isSubscribed,
  loadNewsletterStatus,
  resetNewsletter,
  subscribe,
} from './newsletter';

/**
 * The sign-up must fail closed (no form until the list is on) and must never
 * hand the address to analytics.
 */

const answer = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('newsletter client', () => {
  let track: MockInstance<typeof analytics.track>;

  beforeEach(() => {
    localStorage.clear();
    resetNewsletter();
    track = vi.spyOn(analytics, 'track').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('stays off until the Worker says the list is on', async () => {
    vi.stubGlobal('fetch', answer({ enabled: false }));
    expect(await loadNewsletterStatus()).toBe(false);
    expect(isNewsletterEnabled()).toBe(false);

    resetNewsletter();
    vi.stubGlobal('fetch', answer({ enabled: true }));
    expect(await loadNewsletterStatus()).toBe(true);
    expect(isNewsletterEnabled()).toBe(true);
  });

  it('stays off when the Worker is missing or broken', async () => {
    vi.stubGlobal('fetch', answer('not json at all', 404));
    expect(await loadNewsletterStatus()).toBe(false);
    resetNewsletter();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    expect(await loadNewsletterStatus()).toBe(false);
  });

  it('remembers a sign-up and records it without the address', async () => {
    const fetch = answer({ ok: true });
    vi.stubGlobal('fetch', fetch);
    expect(await subscribe('shaper@example.com', 'footer')).toEqual({ ok: true });
    expect(isSubscribed()).toBe(true);
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    const sent: unknown = JSON.parse(String(init.body));
    expect(sent).toEqual({ email: 'shaper@example.com', source: 'footer', company: '' });
    expect(track.mock.calls).toEqual([
      ['newsletter', { action: 'submitted', source: 'footer' }],
      ['newsletter', { action: 'subscribed', source: 'footer' }],
    ]);
    expect(JSON.stringify(track.mock.calls)).not.toContain('shaper@example.com');
  });

  it('passes the Worker’s reason back, and records a failure', async () => {
    vi.stubGlobal('fetch', answer({ ok: false, error: 'invalid' }, 400));
    expect(await subscribe('nope', 'whats_new')).toEqual({ ok: false, error: 'invalid' });
    expect(isSubscribed()).toBe(false);
    expect(track).toHaveBeenLastCalledWith('newsletter', {
      action: 'failed',
      source: 'whats_new',
      reason: 'invalid',
    });
  });

  it('reads a dropped connection as a network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    expect(await subscribe('shaper@example.com', 'footer')).toEqual({
      ok: false,
      error: 'network',
    });
  });
});
