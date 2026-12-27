/**
 * When to ask for support after an export, and remembering the answer.
 *
 * An export is the moment someone has just got real value out of OpenShaper, so
 * it is the one place a "keeps OpenShaper free" ask reads as a thank-you rather
 * than a toll. The rules below exist to keep it that way:
 *
 * - The file is already downloading when the panel appears. Nothing here can
 *   delay, gate or cancel an export.
 * - Never on a first export. From the second one on, the person clearly uses it.
 * - Rarely. Any ask, even one that is ignored, holds the next one off for
 *   IGNORED_DAYS. "Not now" and clicking through both hold it off for
 *   SNOOZE_DAYS. "I already support" turns it off for good, on trust.
 * - Never on top of the consent banner. An undecided visitor already has one
 *   bar at the bottom of the screen; that export is skipped, not used up.
 *
 * Everything lives in one localStorage key in this browser: an export count, a
 * date and a yes/no. No board content, nothing sent anywhere. Blocked storage
 * means the count never reaches the threshold, so the panel simply never shows.
 */
import { track } from './analytics';
import { getConsent } from './consent';
import { readStored, writeStored } from './persisted';
import { SUPPORT_URL } from './support';
import { isSupportPreview } from './support-preview';

const KEY = 'bs.supportPrompt';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The export that first shows the panel. The first one never does. */
export const SHOW_FROM_EXPORT = 2;
/** "Not now" and a click through to the donation page. */
export const SNOOZE_DAYS = 60;
/** An ask nobody answered still holds the next one off this long. */
export const IGNORED_DAYS = 14;

export interface SupportPromptState {
  /** Exports from this browser, ever. */
  exports: number;
  /** No ask before this time (ms since epoch). 0 = no snooze. */
  snoozedUntil: number;
  /** "I already support" — never ask again. */
  supporter: boolean;
}

export const INITIAL_STATE: SupportPromptState = { exports: 0, snoozedUntil: 0, supporter: false };

function migrate(parsed: unknown): SupportPromptState {
  if (!parsed || typeof parsed !== 'object') return INITIAL_STATE;
  const p = parsed as Partial<Record<keyof SupportPromptState, unknown>>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  return {
    exports: Math.floor(num(p.exports)),
    snoozedUntil: num(p.snoozedUntil),
    supporter: p.supporter === true,
  };
}

export function readState(): SupportPromptState {
  return readStored(KEY, INITIAL_STATE, migrate);
}

/** Pure: should this state ask, at `now`? */
export function shouldAsk(state: SupportPromptState, now: number): boolean {
  return !state.supporter && state.exports >= SHOW_FROM_EXPORT && now >= state.snoozedUntil;
}

/** Pure: the state after one more export, and whether that export asks. */
export function afterExport(
  state: SupportPromptState,
  now: number,
): { state: SupportPromptState; ask: boolean } {
  const next = { ...state, exports: state.exports + 1 };
  const ask = shouldAsk(next, now);
  // Hold the next ask off now, not on dismissal: a panel left to time out, or a
  // tab closed while it shows, must not come straight back on the next export.
  if (ask) next.snoozedUntil = now + IGNORED_DAYS * DAY_MS;
  return { state: next, ask };
}

// --- the panel's visibility, shared between the export call sites and the panel

let visible = false;
let previewing = false;
let exportsAtShow = 0;
const listeners = new Set<() => void>();

function setVisible(next: boolean) {
  if (visible === next) return;
  visible = next;
  for (const l of listeners) l();
}

export function subscribeSupportPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isSupportPromptVisible(): boolean {
  return visible;
}

/**
 * Call right after an export's download has started (beside `markExport()`).
 * Counts the export and, if it is time, raises the panel.
 */
export function noteExport(now = Date.now()): void {
  if (!SUPPORT_URL) return;
  // One ask at a time: skip, without counting, while the consent bar is up.
  if (getConsent() === null) return;
  const { state, ask } = afterExport(readState(), now);
  writeStored(KEY, state);
  if (!ask) return;
  exportsAtShow = state.exports;
  setVisible(true);
  track('support_prompt', { action: 'shown', exports: state.exports });
}

/**
 * Show the panel now, for `?support=preview` (see support-preview.ts). Answers
 * to a preview are not stored or tracked.
 */
export function previewSupportPrompt(): void {
  if (!SUPPORT_URL || !isSupportPreview() || visible) return;
  previewing = true;
  setVisible(true);
}

export type SupportPromptAnswer = 'clicked' | 'not_now' | 'supporter' | 'timed_out';

/** Close the panel and remember the answer. */
export function answerSupportPrompt(answer: SupportPromptAnswer, now = Date.now()): void {
  if (!visible) return;
  if (previewing) {
    previewing = false;
    setVisible(false);
    return;
  }
  const state = readState();
  if (answer === 'supporter') state.supporter = true;
  if (answer === 'clicked' || answer === 'not_now') state.snoozedUntil = now + SNOOZE_DAYS * DAY_MS;
  // 'timed_out' keeps the IGNORED_DAYS hold set when the panel was shown.
  writeStored(KEY, state);
  setVisible(false);
  track('support_prompt', { action: answer, exports: exportsAtShow });
}

/** Test seam. */
export function resetSupportPrompt(): void {
  visible = false;
  previewing = false;
  exportsAtShow = 0;
  listeners.clear();
}
