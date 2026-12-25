// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Lifting a shared board out of the address bar, before anything else can see it.
 *
 * A share link is `/app#board=v1.<payload>` — a whole board, and its Board Info,
 * sitting in the URL. PostHog captures `$current_url` unmasked on every
 * pageview, records the address bar in session replay, and attaches the URL to
 * error reports. So the fragment has to be gone before analytics starts.
 *
 * "Before analytics starts" is a stronger constraint than it reads:
 * `initAnalytics()` runs from a `useEffect` in RootLayout, i.e. after React
 * mounts. Anything React-scoped is already too late. This module is therefore
 * called from `main.tsx` at *module scope*, above `ViteReactSSG(...)`.
 *
 * The payload then lives only here, in memory, until `takeSharedPayload()`
 * hands it over exactly once. It is never stored, never logged, and never put
 * into a React state that could be serialized somewhere.
 *
 * The new editor's links are `/app#curves=v1.<payload>` and are lifted in the same way. They also put
 * `engine=curves` in the address, which is what opens the new editor, on a reload too.
 *
 * `main.tsx` also executes in Node during the static prerender, hence the
 * `typeof window` guard.
 */

import { ENGINE_CURVES, ENGINE_PARAM } from './nurbs-flag';

const PARAM = 'board=';
const CURVES_PARAM = 'curves=';
/** Where a pasted link's payload waits while the page loads anew: this tab's own storage, which is never sent. */
const WAITING = 'bs.curves.link';

/** The extracted payload, awaiting its single reader. */
let pending: string | null = null;
let pendingCurves: string | null = null;

const valueOf = (segments: readonly string[], param: string): string | null => {
  const found = segments.find((s) => s.startsWith(param));
  return found === undefined ? null : found.slice(param.length);
};

/**
 * Read and remove a `board=` fragment from the current URL.
 *
 * Unrelated fragment entries are preserved byte-for-byte — the segments are
 * filtered as raw text rather than round-tripped through `URLSearchParams`,
 * which would re-encode a fragment that was never ours to touch. The query
 * string and path are left exactly as they were.
 */
export function extractSharedFragment(): void {
  if (typeof window === 'undefined') return;
  takeWaiting();
  try {
    const hash = window.location.hash;
    if (!hash) return;

    const segments = hash.slice(1).split('&');
    const board = valueOf(segments, PARAM);
    const curves = valueOf(segments, CURVES_PARAM);
    if (board === null && curves === null) return;

    // Clean the address bar first: a payload that fails to decode below must
    // not be left where analytics would read it.
    const rest = segments
      .filter((s) => !s.startsWith(PARAM) && !s.startsWith(CURVES_PARAM))
      .join('&');
    let { search } = window.location;
    if (curves !== null) {
      const query = new URLSearchParams(search);
      query.set(ENGINE_PARAM, ENGINE_CURVES);
      search = `?${query}`;
    }
    const { pathname } = window.location;
    window.history.replaceState(null, '', `${pathname}${search}${rest ? `#${rest}` : ''}`);

    if (board !== null) pending = decodeURIComponent(board);
    if (curves !== null) pendingCurves = decodeURIComponent(curves);
  } catch {
    // A malformed escape sequence or a history API the browser will not let us
    // call must never stop the editor booting. Worst case the link is ignored.
    pending = null;
    pendingCurves = null;
  }
}

/** The payload of a link that was pasted into this tab before the page loaded anew. */
function takeWaiting(): void {
  try {
    const waited = window.sessionStorage.getItem(WAITING);
    if (waited === null) return;
    window.sessionStorage.removeItem(WAITING);
    pendingCurves = waited;
  } catch {
    // no storage, so nothing waited in it
  }
}

/**
 * A new editor's link pasted into a tab that already shows the app changes only the fragment, which loads
 * nothing: load the page anew. The board leaves the address first, because PostHog notes the address of a
 * page that is left (`$pageleave`).
 */
export function reloadOnPastedLink(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('hashchange', () => {
    if (valueOf(window.location.hash.slice(1).split('&'), CURVES_PARAM) === null) return;
    extractSharedFragment();
    if (pendingCurves === null) return;
    try {
      window.sessionStorage.setItem(WAITING, pendingCurves);
    } catch {
      // no storage: the link is not opened, which is better than a board in the address
      return;
    }
    window.location.reload();
  });
}

/** The new editor's payload, as {@link peekSharedPayload} and {@link clearSharedPayload} have the other's. */
export const peekSharedCurves = (): string | null => pendingCurves;
export const clearSharedCurves = (): void => {
  pendingCurves = null;
};

/**
 * Read the extracted payload without consuming it.
 *
 * Deliberately not a take-once accessor. The only reader is a mount effect,
 * and React StrictMode runs those twice in development — a take-once read
 * would hand the board to the first run, which is then cancelled, and `null`
 * to the second, silently losing the link on exactly the builds we develop
 * against. Consumption is tied to the *decision* instead.
 */
export const peekSharedPayload = (): string | null => pending;

/**
 * Drop the payload, once it has been opened, declined, or failed to decode.
 * After this a remount cannot re-apply a board the user already dealt with.
 */
export const clearSharedPayload = (): void => {
  pending = null;
};
