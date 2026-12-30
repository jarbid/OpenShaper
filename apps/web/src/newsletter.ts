/**
 * Email updates: the client half of the sign-up. The Worker half, and the
 * provider it talks to, is worker/newsletter.ts; setup is in
 * docs/design/newsletter.md.
 *
 * Everything here fails closed. Until the site's Worker says the list is set up,
 * `isNewsletterEnabled()` is false and every sign-up form renders nothing, so a
 * dev server, a fork, the desktop app or a list that is not connected yet never
 * shows a form that cannot work.
 *
 * The address itself only ever goes to the Worker. Analytics records that a
 * form was shown or sent and how it went, never what was typed.
 */
import { useEffect, useState } from 'react';
import { track } from './analytics';
import { readStored, writeStored } from './persisted';

export const NEWSLETTER_STATUS_PATH = '/api/newsletter/status';
export const NEWSLETTER_SUBSCRIBE_PATH = '/api/newsletter/subscribe';

/** Where a sign-up form sits. Matches SOURCES in worker/newsletter.ts. */
export type SignupSource = 'export_panel' | 'whats_new' | 'footer' | 'changelog_page';

export type SubscribeError = 'invalid' | 'not_configured' | 'provider' | 'network';
export type SubscribeResult = { ok: true } | { ok: false; error: SubscribeError };

export type NewsletterAction =
  | 'shown'
  | 'submitted'
  | 'subscribed'
  | 'failed'
  | 'not_now'
  | 'timed_out';

const KEY = 'bs.newsletter';
const TIMEOUT_MS = 8000;

/**
 * `?updates=preview` shows every sign-up form, and the export panel's updates
 * ask, straight away, before the list is connected. A preview sign-up only
 * pretends: nothing is sent, stored or tracked.
 */
export function isUpdatesPreview(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('updates') === 'preview';
  } catch {
    return false;
  }
}

// --- is the list on?

let enabled = false;
let loading: Promise<boolean> | null = null;
let waitingForOnline = false;
const listeners = new Set<() => void>();

/** Ask the Worker once per page load whether the list is set up. */
export function loadNewsletterStatus(path = NEWSLETTER_STATUS_PATH): Promise<boolean> {
  if (isUpdatesPreview()) {
    setEnabled(true);
    return Promise.resolve(true);
  }
  // The editor works offline; a request it knows will fail only adds a console
  // error. Ask once the connection is back instead.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (!waitingForOnline && typeof window !== 'undefined') {
      waitingForOnline = true;
      window.addEventListener(
        'online',
        () => {
          waitingForOnline = false;
          void loadNewsletterStatus(path);
        },
        { once: true },
      );
    }
    return Promise.resolve(false);
  }
  loading ??= fetchStatus(path).then((on) => {
    setEnabled(on);
    return on;
  });
  return loading;
}

async function fetchStatus(path: string): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return false;
    const body: unknown = await res.json();
    return !!body && typeof body === 'object' && (body as { enabled?: unknown }).enabled === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function setEnabled(next: boolean) {
  if (enabled === next) return;
  enabled = next;
  for (const l of listeners) l();
}

/** Synchronous answer for code that cannot wait (the export panel). False until loaded. */
export function isNewsletterEnabled(): boolean {
  return enabled;
}

/** Whether to render a sign-up form at all. Starts the status check on first use. */
export function useNewsletterEnabled(): boolean {
  const [on, setOn] = useState(enabled);
  useEffect(() => {
    const update = () => setOn(enabled);
    listeners.add(update);
    void loadNewsletterStatus();
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return on;
}

// --- has this browser signed up?

interface StoredState {
  subscribed: boolean;
}

function migrate(parsed: unknown): StoredState {
  return { subscribed: !!parsed && (parsed as { subscribed?: unknown }).subscribed === true };
}

/**
 * True once a sign-up from this browser went through (the confirmation email is
 * on its way). Only stops this browser asking again; it is not a list of anyone.
 */
export function isSubscribed(): boolean {
  return readStored(KEY, { subscribed: false }, migrate).subscribed;
}

function markSubscribed(): void {
  writeStored(KEY, { subscribed: true });
}

// --- signing up

export function trackNewsletter(
  action: NewsletterAction,
  source: SignupSource,
  extra: Record<string, unknown> = {},
): void {
  if (isUpdatesPreview()) return;
  track('newsletter', { action, source, ...extra });
}

/**
 * Send one sign-up. `company` is the form's hidden honeypot field, passed
 * through untouched so the Worker can drop bots.
 */
export async function subscribe(
  email: string,
  source: SignupSource,
  company = '',
): Promise<SubscribeResult> {
  if (isUpdatesPreview()) return { ok: true };
  trackNewsletter('submitted', source);
  const result = await post(email, source, company);
  if (result.ok) {
    markSubscribed();
    trackNewsletter('subscribed', source);
  } else {
    trackNewsletter('failed', source, { reason: result.error });
  }
  return result;
}

async function post(
  email: string,
  source: SignupSource,
  company: string,
): Promise<SubscribeResult> {
  if (typeof fetch !== 'function') return { ok: false, error: 'network' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(NEWSLETTER_SUBSCRIBE_PATH, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email, source, company }),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      // A non-JSON answer is handled below like any other failure.
    }
    const b = (body ?? {}) as { ok?: unknown; error?: unknown };
    if (res.ok && b.ok === true) return { ok: true };
    if (b.error === 'invalid') return { ok: false, error: 'invalid' };
    if (b.error === 'not_configured') return { ok: false, error: 'not_configured' };
    return { ok: false, error: 'provider' };
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/** Test seam. `on` = behave as if the Worker had already said the list is on. */
export function resetNewsletter(on = false): void {
  enabled = on;
  loading = on ? Promise.resolve(true) : null;
  listeners.clear();
}
