// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Share links: turning a codec fragment into an address someone else can open.
 *
 * The codec (`@openshaper/io` share-link.ts) knows nothing about origins — it
 * only produces the `v1.…` payload. This module is the app half: which origin
 * the link should point at, and whether the result is short enough to be worth
 * copying.
 *
 * The origin question exists because of the desktop build. In Tauri the page is
 * served from an internal scheme, so `location.origin` would produce a link only
 * that machine can open. A desktop user sharing to a forum needs the public web
 * address, which is what `SITE_URL` already is.
 */
import {
  ShareLinkError,
  SHARE_URL_MAX_CHARS,
  SHARE_URL_WARN_CHARS,
  type ShareLinkErrorCode,
} from '@openshaper/io';
import { shareOrigin } from './share-origin';

export { copyToClipboard, isTauri, shareOrigin } from './share-origin';

/** Assemble the full link. The payload is a fragment, so it never leaves the browser. */
export const buildShareUrl = (fragment: string): string => `${shareOrigin()}/app#board=${fragment}`;

/**
 * How a generated link measures up.
 *
 * - `ok`     — copy it.
 * - `warn`   — copyable, but long enough that some forums will mangle or reject it.
 * - `reject` — refuse, and offer the `.board` file instead.
 *
 * Measured on the *whole URL*, per the issue. The accept side measures the
 * payload alone (the codec's own cap), which is deliberately a touch more
 * permissive — the recipient's origin is not the sharer's, and a link
 * OpenShaper generates must always be one OpenShaper opens.
 */
export type ShareSize = 'ok' | 'warn' | 'reject';

export const shareSize = (url: string): ShareSize => {
  if (url.length > SHARE_URL_MAX_CHARS) return 'reject';
  if (url.length > SHARE_URL_WARN_CHARS) return 'warn';
  return 'ok';
};

/**
 * A human size for the link, so the dialog can say how big it is without
 * showing three kilobytes of URL. The payload is Base64URL, so one character is
 * one byte.
 */
export const shareSizeLabel = (url: string): string =>
  url.length < 1024 ? `${url.length} bytes` : `${(url.length / 1024).toFixed(1)} KB`;

/**
 * What to tell someone whose share link did not open.
 *
 * A fixed table, looked up by code. Never the raw parser message and never any
 * part of the payload: a decode failure is a bad *input*, so its text must not
 * carry board content into a toast, a screenshot or an error report.
 */
const SHARE_ERRORS: Record<ShareLinkErrorCode, string> = {
  unsupported: 'This browser cannot open share links — it needs updating.',
  'bad-envelope': "That link isn't an OpenShaper share link.",
  'too-large': 'That share link is too large to open.',
  'decompress-failed': 'That share link is damaged or incomplete.',
  'too-large-decoded': 'That shared board is too large to open.',
  'bad-board': 'That share link could not be read — it may be from a newer OpenShaper.',
};

export const shareLinkMessage = (e: unknown): string =>
  e instanceof ShareLinkError ? SHARE_ERRORS[e.code] : 'That share link could not be opened.';
