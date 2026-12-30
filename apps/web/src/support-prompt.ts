/**
 * When to ask for something after an export, and remembering the answer.
 *
 * There are two asks: support (Buy Me a Coffee) and email updates (the mailing
 * list, see newsletter.ts). They share this one slot, so an export never shows
 * both, and any ask holds every other ask off for IGNORED_DAYS. When both are
 * due they take turns, support first. Each keeps its own "Not now": saying it to
 * one does not stop the other coming up after the gap. Any future post-export
 * prompt belongs in this slot too, for the same reason.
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
import { isNewsletterEnabled, isSubscribed, isUpdatesPreview, trackNewsletter } from './newsletter';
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

/** Which ask the panel shows. */
export type AskKind = 'support' | 'updates';

export interface SupportPromptState {
  /** Exports from this browser, ever. */
  exports: number;
  /** No support ask before this time (ms since epoch). 0 = no snooze. */
  snoozedUntil: number;
  /** "I already support" — never ask again. */
  supporter: boolean;
  /** No updates ask before this time (ms since epoch). 0 = no snooze. */
  updatesSnoozedUntil: number;
  /** When either ask was last shown (ms since epoch). 0 = never. */
  lastAskAt: number;
  /** Which ask was shown last, so the two take turns. */
  lastKind: AskKind | null;
}

export const INITIAL_STATE: SupportPromptState = {
  exports: 0,
  snoozedUntil: 0,
  supporter: false,
  updatesSnoozedUntil: 0,
  lastAskAt: 0,
  lastKind: null,
};

function migrate(parsed: unknown): SupportPromptState {
  if (!parsed || typeof parsed !== 'object') return INITIAL_STATE;
  const p = parsed as Partial<Record<keyof SupportPromptState, unknown>>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  const snoozedUntil = num(p.snoozedUntil);
  // State saved before the updates ask existed only knows about support asks.
  // Treat its snooze as the last ask too, so nobody who just saw one gets the
  // other straight away.
  const legacy = p.lastAskAt === undefined;
  return {
    exports: Math.floor(num(p.exports)),
    snoozedUntil,
    supporter: p.supporter === true,
    updatesSnoozedUntil: num(p.updatesSnoozedUntil),
    lastAskAt: legacy ? Math.max(0, snoozedUntil - IGNORED_DAYS * DAY_MS) : num(p.lastAskAt),
    lastKind:
      p.lastKind === 'support' || p.lastKind === 'updates'
        ? p.lastKind
        : legacy && snoozedUntil > 0
          ? 'support'
          : null,
  };
}

export function readState(): SupportPromptState {
  return readStored(KEY, INITIAL_STATE, migrate);
}

/** Pure: is the support ask due for this state, at `now`? */
export function shouldAsk(
  state: Pick<SupportPromptState, 'exports' | 'snoozedUntil' | 'supporter'>,
  now: number,
): boolean {
  return !state.supporter && state.exports >= SHOW_FROM_EXPORT && now >= state.snoozedUntil;
}

/** Which asks can be made at all right now (a support link exists, the list is on, …). */
export interface AskAvailability {
  support: boolean;
  updates: boolean;
}

const SUPPORT_ONLY: AskAvailability = { support: true, updates: false };

/** Pure: which ask, if any, this state makes at `now`. */
export function pickAsk(
  state: SupportPromptState,
  now: number,
  available: AskAvailability = SUPPORT_ONLY,
): AskKind | null {
  if (state.exports < SHOW_FROM_EXPORT) return null;
  // The shared gap: one ask of any kind holds every other off.
  if (state.lastAskAt > 0 && now < state.lastAskAt + IGNORED_DAYS * DAY_MS) return null;
  const support = available.support && shouldAsk(state, now);
  const updates = available.updates && now >= state.updatesSnoozedUntil;
  if (support && updates) return state.lastKind === 'support' ? 'updates' : 'support';
  if (support) return 'support';
  if (updates) return 'updates';
  return null;
}

/** Pure: the state after one more export, and whether (and with what) that export asks. */
export function afterExport(
  state: SupportPromptState,
  now: number,
  available: AskAvailability = SUPPORT_ONLY,
): { state: SupportPromptState; ask: boolean; kind: AskKind | null } {
  const next = { ...state, exports: state.exports + 1 };
  const kind = pickAsk(next, now, available);
  // Hold the next ask off now, not on dismissal: a panel left to time out, or a
  // tab closed while it shows, must not come straight back on the next export.
  if (kind) {
    next.lastAskAt = now;
    next.lastKind = kind;
    const hold = now + IGNORED_DAYS * DAY_MS;
    if (kind === 'support') next.snoozedUntil = hold;
    else next.updatesSnoozedUntil = hold;
  }
  return { state: next, ask: kind !== null, kind };
}

// --- the panel's visibility, shared between the export call sites and the panel

let visible = false;
let kind: AskKind = 'support';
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

/** Which ask the panel is showing (meaningful while it is visible). */
export function getPromptKind(): AskKind {
  return kind;
}

/**
 * Call right after an export's download has started (beside `markExport()`).
 * Counts the export and, if it is time, raises the panel.
 */
export function noteExport(now = Date.now()): void {
  const available: AskAvailability = {
    support: !!SUPPORT_URL,
    updates: isNewsletterEnabled() && !isSubscribed(),
  };
  if (!available.support && !available.updates) return;
  // One ask at a time: skip, without counting, while the consent bar is up.
  if (getConsent() === null) return;
  const result = afterExport(readState(), now, available);
  writeStored(KEY, result.state);
  if (!result.kind) return;
  exportsAtShow = result.state.exports;
  kind = result.kind;
  setVisible(true);
  if (kind === 'support') track('support_prompt', { action: 'shown', exports: exportsAtShow });
  else trackNewsletter('shown', 'export_panel', { exports: exportsAtShow });
}

/**
 * Show the panel now, for `?support=preview` (see support-preview.ts) or
 * `?updates=preview` (see newsletter.ts). Answers to a preview are not stored or
 * tracked.
 */
export function previewSupportPrompt(): void {
  if (visible) return;
  if (SUPPORT_URL && isSupportPreview()) kind = 'support';
  else if (isUpdatesPreview()) kind = 'updates';
  else return;
  previewing = true;
  setVisible(true);
}

/**
 * `subscribed` closes the updates ask after a sign-up went through; the form
 * itself has already recorded the sign-up.
 */
export type SupportPromptAnswer = 'clicked' | 'not_now' | 'supporter' | 'timed_out' | 'subscribed';

/** Close the panel and remember the answer. */
export function answerSupportPrompt(answer: SupportPromptAnswer, now = Date.now()): void {
  if (!visible) return;
  if (previewing) {
    previewing = false;
    setVisible(false);
    return;
  }
  const state = { ...readState() };
  // 'timed_out' keeps the IGNORED_DAYS hold set when the panel was shown.
  if (kind === 'support') {
    if (answer === 'supporter') state.supporter = true;
    if (answer === 'clicked' || answer === 'not_now') {
      state.snoozedUntil = now + SNOOZE_DAYS * DAY_MS;
    }
  } else if (answer === 'not_now') {
    state.updatesSnoozedUntil = now + SNOOZE_DAYS * DAY_MS;
  }
  writeStored(KEY, state);
  setVisible(false);
  if (kind === 'support') track('support_prompt', { action: answer, exports: exportsAtShow });
  else if (answer === 'not_now' || answer === 'timed_out') {
    trackNewsletter(answer, 'export_panel', { exports: exportsAtShow });
  }
}

/** Test seam. */
export function resetSupportPrompt(): void {
  visible = false;
  kind = 'support';
  previewing = false;
  exportsAtShow = 0;
  listeners.clear();
}
